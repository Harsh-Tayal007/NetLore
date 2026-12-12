import { createHash } from "node:crypto";
import { sql } from "kysely";
import { z } from "zod";
import { withOwner, type AppDb } from "../../db/database";
import { writeLibrary, type LibraryTransaction } from "../library/transactions";
import { privateShareText, shareBookmarkUrl } from "./bookmark-input";
import { shareItemLimit } from "./collections";
import { publishedShares } from "./published";

const id = z.uuid();
const uniqueIds = (max: number) => z.array(id).max(max).refine((ids) => new Set(ids).size === ids.length);
const publicTitle = z.string().trim().max(100).regex(/^[^\p{Cc}\p{Cs}]*$/u);
export const snapshotInput = z.object({
  collection: id.nullable(), replace: id.nullable(), title: publicTitle,
  bookmarks: uniqueIds(shareItemLimit).refine((value) => value.length > 0),
  children: uniqueIds(12), includeTitles: z.boolean(), includeName: z.boolean(),
  includeNotes: z.boolean(), includeTags: z.boolean(), expiry: z.enum(["never","7","30"]),
});
export type SnapshotInput = z.infer<typeof snapshotInput>;
export type SharedBookmark = { url: string; title?: string; note?: string; tags?: string[]; folder?: string };
type SnapshotRow = SharedBookmark & { ref?: string };
type BookmarkSource = { id: string; url: string; title: string | null; note: string | null; tags: string[]; host: string; folders: string[] };

async function folderScope(tx: LibraryTransaction, owner: string, collection: string | null) {
  if (!collection) return { root: null, children: [] };
  const root = await tx.selectFrom("collection").select(["id","title"]).where("owner_id","=",owner).where("id","=",collection).executeTakeFirst();
  if (!root) return null;
  const children = await tx.selectFrom("collection").select(["id","title"]).where("owner_id","=",owner)
    .where("parent_id","=",root.id).orderBy("position").orderBy("id").limit(40).execute();
  return { root, children };
}

async function bookmarks(tx: LibraryTransaction, owner: string, bookmarkIds: string[], folderIds: string[]) {
  const { rows } = await sql<BookmarkSource>`
    SELECT b.id, b.original_url AS url, b.title, b.note, u.host,
      ARRAY(SELECT t.name FROM public.bookmark_tag bt JOIN public.personal_tag t ON (t.id,t.owner_id)=(bt.tag_id,bt.owner_id)
        WHERE bt.owner_id=b.owner_id AND bt.bookmark_id=b.id ORDER BY t.normalized_name) AS tags,
      ARRAY(SELECT i.collection_id::text FROM public.collection_item i
        WHERE i.owner_id=b.owner_id AND i.bookmark_id=b.id AND i.collection_id=ANY(${folderIds}::uuid[]) ORDER BY i.collection_id) AS folders
    FROM public.bookmark b JOIN public.private_url u ON (u.id,u.owner_id)=(b.private_url_id,b.owner_id)
    WHERE b.owner_id=${owner}
      AND (cardinality(${bookmarkIds}::uuid[]) = 0 OR b.id=ANY(${bookmarkIds}::uuid[]))
      AND (cardinality(${folderIds}::uuid[]) = 0 OR EXISTS (SELECT 1 FROM public.collection_item i
        WHERE i.owner_id=b.owner_id AND i.bookmark_id=b.id AND i.collection_id=ANY(${folderIds}::uuid[])))
    ORDER BY b.saved_at DESC,b.id LIMIT 100`.execute(tx);
  return rows;
}

export function bookmarkShareChoices(db: AppDb, owner: string, origin: string, collection: string | null, selected: string[]) {
  return withOwner(db,owner,async (tx) => {
    const scope = await folderScope(tx,owner,collection);
    if (!scope || (!scope.root && !selected.length)) return null;
    const rows = await bookmarks(tx,owner,selected,scope.root ? [scope.root.id,...scope.children.map(({id}) => id)] : []);
    return {
      title: scope.root?.title ?? "", children: scope.children,
      choices: rows.map(({ id, url, title, host, folders }) => ({
        id, label: title || host, host, folders, safe: Boolean(shareBookmarkUrl(url,origin)),
      })),
    };
  });
}

async function buildSnapshot(tx: LibraryTransaction, owner: string, origin: string, source: SnapshotInput) {
  if (!snapshotInput.safeParse(source).success || (!source.collection && source.children.length)) return null;
  const scope = await folderScope(tx,owner,source.collection);
  if (!scope) return null;
  const folders = scope.children.filter(({ id }) => source.children.includes(id));
  if (folders.length !== source.children.length) return null;
  const rows = await bookmarks(tx,owner,source.bookmarks,scope.root ? [scope.root.id,...source.children] : []);
  if (rows.length !== source.bookmarks.length) return null;
  const byId = new Map(rows.map((row) => [row.id,row]));
  const result: SnapshotRow[] = [];
  for (const id of source.bookmarks) {
    const row = byId.get(id);
    if (!row) return null;
    const link = shareBookmarkUrl(row.url,origin);
    if (!link) return null;
    const folder = source.includeName ? folders.find(({ id }) => row.folders.includes(id))?.title : undefined;
    result.push({ ...link, ...(source.includeTitles && row.title ? { title:row.title } : {}),
      ...(source.includeNotes && row.note ? { note:row.note } : {}),
      ...(source.includeTags && row.tags.length ? { tags:row.tags } : {}), ...(folder ? { folder } : {}) });
  }
  const refs = [...new Set(result.flatMap(({ ref }) => ref ? [ref] : []))];
  if (refs.length) {
    const { rows: [published] } = await sql<{ n:number }>`SELECT count(*)::int AS n FROM (${sql.raw(publishedShares)}) p
      WHERE p.kind || ':' || p.key = ANY(${refs}::text[])`.execute(tx);
    if (published.n !== refs.length) return null;
  }
  const title = source.title || (source.includeName ? scope.root?.title.trim().slice(0,100) : "") || "Shared bookmarks";
  if (!publicTitle.safeParse(title).success || privateShareText(title) ||
    result.some(({ title, note, folder, tags }) => [title, note, folder, ...(tags ?? [])].some((text) => text && privateShareText(text)))) return null;
  const digest = createHash("sha256").update(JSON.stringify([source,title,result])).digest("hex");
  return { title, result, digest };
}

export function previewBookmarkSnapshot(db: AppDb, owner: string, origin: string, source: SnapshotInput) {
  return withOwner(db,owner,async (tx) => {
    const result = await buildSnapshot(tx,owner,origin,source);
    return result ? { title:result.title, digest:result.digest, bookmarks:result.result.map(({ url,title,note,tags,folder }) =>
      ({ url,title,note,tags,folder })) } : null;
  });
}

export function storeBookmarkSnapshot(db: AppDb, owner: string, origin: string, source: SnapshotInput, digest: string) {
  return writeLibrary(db,owner,async (tx) => {
    const plan = await buildSnapshot(tx,owner,origin,source);
    if (!plan || plan.digest !== digest) return "stale";
    const { rows:[counts] } = await sql<{ active:number; recent:number }>`
      SELECT count(*) FILTER (WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at>statement_timestamp()))::int AS active,
        count(*) FILTER (WHERE bookmark_snapshot IS NOT NULL AND updated_at>statement_timestamp()-interval '10 minutes')::int AS recent
      FROM public.collection_share WHERE owner_id=${owner}`.execute(tx);
    if (counts.recent >= 8 || (!source.replace && counts.active >= 25)) return "limit";
    const days = source.expiry === "never" ? null : Number(source.expiry);
    const expiry = sql`CASE WHEN ${days}::int IS NULL THEN NULL ELSE clock_timestamp() + make_interval(days=>${days}::int) END`;
    const snapshot = JSON.stringify(plan.result);
    const { rows:[saved] } = source.replace
      ? await sql<{ token:string }>`UPDATE public.collection_share SET title=${plan.title},bookmark_snapshot=${snapshot}::jsonb,
          source_bookmarks=${source.bookmarks}::uuid[],expires_at=${expiry},updated_at=clock_timestamp()
          WHERE token=${source.replace}::uuid AND owner_id=${owner} AND revoked_at IS NULL AND bookmark_snapshot IS NOT NULL
          AND collection_id IS NOT DISTINCT FROM ${source.collection}::uuid
          AND (expires_at IS NULL OR expires_at>statement_timestamp()) RETURNING token`.execute(tx)
      : await sql<{ token:string }>`INSERT INTO public.collection_share (owner_id,collection_id,title,records,bookmark_snapshot,source_bookmarks,expires_at)
          VALUES (${owner},${source.collection}::uuid,${plan.title},ARRAY[]::text[],${snapshot}::jsonb,${source.bookmarks}::uuid[],${expiry}) RETURNING token`.execute(tx);
    return saved ?? "stale";
  });
}

export function listShareLinks(db: AppDb, owner: string) {
  return withOwner(db,owner,async (tx) => (await sql<{
    token:string; title:string; collection_id:string | null; created_at:Date; expires_at:Date | null; source_bookmarks:string[] | null;
    status:"active" | "revoked" | "expired"; saved:boolean;
  }>`SELECT token,title,collection_id,created_at,expires_at,source_bookmarks,bookmark_snapshot IS NOT NULL AS saved,
    CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at<=statement_timestamp() THEN 'expired' ELSE 'active' END AS status
    FROM public.collection_share WHERE owner_id=${owner} ORDER BY created_at DESC,token LIMIT 50`.execute(tx)).rows);
}

export function revokeBookmarkSnapshot(db: AppDb, owner: string, token: string) {
  return writeLibrary(db,owner,async (tx) => (await sql`UPDATE public.collection_share
    SET revoked_at=clock_timestamp(),bookmark_snapshot='[]'::jsonb,source_bookmarks=ARRAY[]::uuid[]
    WHERE owner_id=${owner} AND token=${token}::uuid AND revoked_at IS NULL AND bookmark_snapshot IS NOT NULL`
    .execute(tx)).numAffectedRows===BigInt(1));
}
