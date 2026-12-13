import type { Pool } from "pg";
import { sql, type Transaction } from "kysely";
import { withOwner, type AppDb, type Database } from "../../db/database";
import type { readFandomFilters, readFandomMutation, FandomSection } from "./input";
import type { FandomAppearance } from "./appearance";
import type { ArchiveDocument, archiveKinds } from "../archive/input";
import type { ReviewedRatio } from "../archive/repository";
import type { Availability } from "../directory/monitoring";

const pageSize = 25;
type Term = { slug: string; name: string };
type State = "draft" | "published" | "withdrawn";
export type FandomListing = { id: string; slug: string; title: string; summary: string; category: string; categoryName: string;
  appearance: FandomAppearance; tags: string[]; tagSlugs: string[]; publishedAt: string | null };
type FeedRecord = { slug: string; title: string; summary: string };
export type FandomFeedCard = FeedRecord & (
  { kind: "resource"; host: string; url: string; availability: Availability | null }
  | { kind: keyof typeof archiveKinds; origin: ArchiveDocument["origin"]["status"]; event: ArchiveDocument["events"][number] | null; ratio: ReviewedRatio | null });
export type FandomFeedItem = { id: string; group: "resource" | "archive"; spoiler: boolean; card: FandomFeedCard | null };
export type FandomLink = { slug: string; title: string; spoiler: boolean };
export type FandomDetail = FandomListing & {
  id: string; introduction: string; tags: string[]; aliases: string[]; revision: number; authorHandle: string | null; authorName: string | null;
  resources: FandomLink[]; archive: FandomLink[];
};
type StaffRow = { slug: string; title: string; state: State; category?: string; appearance?: FandomAppearance; updatedAt?: string };
type StaffTerms = { categories: Term[]; tags: Term[] };
export type StaffFandomIndex = StaffTerms & { rows: StaffRow[] };

export async function listFandomManagement(pool: Pool, session: string, query: string, state?: string, category?: string, after?: string) {
  const { rows } = await pool.query<{ data: { rows: StaffRow[]; count: number } }>(
    "SELECT public.list_fandom_management($1,$2,$3,$4,$5) AS data", [session,query,state ?? null,category ?? null,after ?? null],
  );
  return rows[0]?.data ?? null;
}
// Page by community so a large catalog cannot trigger an unbounded staff scan.
export async function pendingFandomAssociations(pool: Pool, session: string, after?: string) {
  const page = await listFandomManagement(pool, session, "", undefined, undefined, after);
  if (!page) return null;
  const slugs = page.rows.slice(0, 25).map((row) => row.slug);
  const { rows } = await pool.query<{ slug: string; title: string; pending: number; approvable: number }>(`
    WITH communities AS MATERIALIZED (
      SELECT public.fandom_staff($1, slug, NULL, false) AS data FROM unnest($2::text[]) AS slug
    )
    SELECT data->>'slug' AS slug, data->>'title' AS title, count(*)::int AS pending,
      (count(*) FILTER (WHERE (link->>'canApprove')::boolean))::int AS approvable
    FROM communities CROSS JOIN LATERAL jsonb_array_elements(data->'links') AS link
    WHERE NOT (link->>'approved')::boolean
    GROUP BY 1,2 ORDER BY 1`, [session, slugs]);
  return { rows, count: rows.reduce((sum, row) => sum + row.pending, 0), next: page.rows.length > 25 ? slugs[24] : undefined };
}

export type StaffFandom = StaffTerms & StaffRow & {
  head: number; published: number | null; canPublish: boolean; canManage: boolean;
  summary: string; introduction: string; category: string; aliases: string[]; draftTags: string[]; moderators: string[]; appearance: FandomAppearance;
  links: { id: string; token: string; kind: "resource" | "archive"; slug: string | null; title: string | null; spoiler: boolean; approved: boolean; canApprove: boolean }[];
};

const listingFields = 'id,slug,title,summary,category,category_name AS "categoryName",appearance,tags,tag_slugs AS "tagSlugs",published_at::text AS "publishedAt"';

export async function listFandoms(pool: Pool, filters: ReturnType<typeof readFandomFilters>) {
  const { query, category, tag, after } = filters;
  const [result, facets, tags, recent] = await Promise.all([
    pool.query<FandomListing>(`
      SELECT ${listingFields} FROM public.fandom_catalog f
      WHERE ($1::text IS NULL OR slug > $1) AND ($2::text IS NULL OR category = $2)
        AND ($4::text IS NULL OR $4 = ANY(tag_slugs))
        AND ($3::text = '' OR search_text @@ plainto_tsquery('pg_catalog.simple', $3)
             OR lower(regexp_replace($3,'[[:space:]]+','-','g')) = slug
             OR strpos(lower(normalize(title, NFC)), lower(normalize($3, NFC))) > 0
             OR strpos(lower(normalize(category_name, NFC)), lower(normalize($3, NFC))) > 0
             OR EXISTS (SELECT FROM unnest(aliases || tags) AS item(name)
                        WHERE strpos(lower(normalize(name, NFC)), lower(normalize($3, NFC))) > 0
                           OR lower(regexp_replace($3,'[[:space:]]+','-','g')) = lower(name))
             OR EXISTS (SELECT FROM public.fandom_public_tag_alias a WHERE a.tag=ANY(f.tag_slugs)
                        AND strpos(lower(a.name), lower(normalize($3, NFC))) > 0))
      ORDER BY slug LIMIT 26`, [after ?? null, category ?? null, query, tag ?? null]),
    pool.query<Term>("SELECT DISTINCT category AS slug, category_name AS name FROM public.fandom_catalog ORDER BY name, slug"),
    pool.query<Term>(`SELECT DISTINCT t.slug,t.name FROM public.fandom_catalog f
      CROSS JOIN LATERAL unnest(f.tag_slugs,f.tags) AS t(slug,name)
      WHERE ($1::text IS NULL OR f.category=$1) ORDER BY t.name,t.slug`, [category ?? null]),
    !query && !category && !tag && !after ? pool.query<FandomListing>(`SELECT ${listingFields} FROM public.fandom_catalog
      WHERE published_at IS NOT NULL ORDER BY published_at DESC,slug LIMIT 3`) : null,
  ]);
  return { rows: result.rows.slice(0, pageSize), next: result.rows.length > pageSize ? result.rows[pageSize - 1].slug : null,
    categories: facets.rows, tags: tags.rows, recent: recent?.rows ?? [] };
}

export async function readFandom(pool: Pool, slug: string) {
  const { rows } = await pool.query<FandomDetail>(`
    SELECT ${listingFields}, f.introduction, f.aliases,
      f.revision, f.author_handle AS "authorHandle", f.author_name AS "authorName",
      ARRAY(SELECT row_to_json(r) FROM (SELECT slug,title,spoiler FROM public.fandom_resources WHERE fandom=f.slug ORDER BY slug) r) AS resources,
      ARRAY(SELECT row_to_json(a) FROM (SELECT slug,title,spoiler FROM public.fandom_archive WHERE fandom=f.slug ORDER BY slug) a) AS archive
    FROM public.fandom_catalog f WHERE f.slug=$1`, [slug]);
  return rows[0] ?? null;
}

export async function fandomsForRecord(pool: Pool, kind: "resource" | "archive", slug: string) {
  const view = kind === "resource" ? "public.fandom_resources" : "public.fandom_archive";
  const { rows } = await pool.query<{ slug: string; title: string }>(
    `SELECT f.slug,f.title FROM ${view} a JOIN public.fandom_catalog f ON f.slug=a.fandom
     WHERE a.slug=$1 ORDER BY f.slug LIMIT 12`, [slug],
  );
  return rows;
}

export async function fandomPaths(pool: Pool) {
  const { rows } = await pool.query<{ slug: string }>("SELECT slug FROM public.fandom_catalog ORDER BY slug LIMIT 10000");
  return rows.map(({ slug }) => "/fandoms/" + slug);
}

export async function fandomStaff(pool: Pick<Pool, "query">, session: string, slug: string, after: null, assignedOnly: boolean): Promise<StaffFandom | null>;
export async function fandomStaff(pool: Pick<Pool, "query">, session: string, slug: null, after: string | null, assignedOnly: boolean): Promise<StaffFandomIndex | null>;
export async function fandomStaff(pool: Pick<Pool, "query">, session: string, slug: string | null, after: string | null, assignedOnly: boolean) {
  const { rows: [row] } = await pool.query<{ data: StaffFandom | StaffFandomIndex | null }>(
    "SELECT public.fandom_staff($1,$2,$3,$4) AS data", [session, slug, after, assignedOnly],
  );
  return row.data;
}

export async function mutateFandom(pool: Pick<Pool, "query">, session: string, mutation: NonNullable<ReturnType<typeof readFandomMutation>>) {
  if (mutation.operation === "tag_alias") {
    const { rows: [row] } = await pool.query<{ outcome: string }>("SELECT public.add_fandom_tag_alias($1,$2,$3) AS outcome",
      [session, mutation.slug, mutation.payload.name]);
    return row.outcome;
  }
  const { rows: [row] } = await pool.query<{ outcome: string }>("SELECT public.fandom_mutate($1,$2,$3,$4,$5) AS outcome",
    [session, mutation.operation, mutation.slug, mutation.expected, JSON.stringify(mutation.payload)]);
  return row.outcome;
}

function privateFollows(tx: Transaction<Database>, userId: string) {
  return tx.selectFrom("fandom_follow as a").leftJoin("fandom_catalog as f", "f.id", "a.community_id")
    .select(["a.community_id as communityId", "a.created_at as followedAt", "f.slug", "f.title"]).where("a.user_id", "=", userId);
}

export function readFandomFollows(db: AppDb, userId: string, after?: string) {
  return withOwner(db, userId, async (tx) => {
    const query = privateFollows(tx, userId).orderBy("a.community_id").limit(pageSize + 1);
    const rows = await (after ? query.where("a.community_id", ">", after) : query).execute();
    return { rows: rows.slice(0, pageSize), next: rows.length > pageSize ? rows[pageSize - 1].communityId : null };
  });
}

export function readFandomFollowArchive(tx: Transaction<Database>, userId: string) {
  return privateFollows(tx, userId).orderBy("a.community_id").limit(5001).execute();
}

export function followedFandomIds(db: AppDb, userId: string, ids: string[]) {
  return withOwner(db, userId, async (tx) => new Set(ids.length ? (await tx.selectFrom("fandom_follow").select("community_id")
    .where("user_id", "=", userId).where("community_id", "in", ids).execute()).map((row) => row.community_id) : []));
}

export function loadFollowedCards(db: AppDb, userId: string, after?: string) {
  return withOwner(db, userId, async (tx) => {
    const { rows } = await sql<{ communityId: string; entry: FandomListing | null }>`
      SELECT a.community_id AS "communityId", (SELECT row_to_json(item) FROM (
        SELECT ${sql.raw(listingFields)} FROM public.fandom_catalog WHERE id=a.community_id
      ) item) AS entry
      FROM public.fandom_follow a WHERE a.user_id=${userId} AND (${after ?? null}::uuid IS NULL OR a.community_id>${after ?? null})
      ORDER BY a.community_id LIMIT 26`.execute(tx);
    return { rows: rows.slice(0, pageSize), next: rows.length > pageSize ? rows[pageSize - 1].communityId : null };
  });
}

export async function fandomManagementAccess(pool: Pool, sessionId: string, slug: string) {
  const { rows: [row] } = await pool.query<{ scope: "staff" | "assigned" | null }>(
    "SELECT public.fandom_management_access($1,$2) AS scope", [sessionId, slug],
  );
  return row?.scope ?? null;
}

export async function loadFandomFeed(pool: Pool, slug: string, section: FandomSection, after?: string) {
  const group = section === "resources" ? "resource" : section === "archive" ? "archive" : null;
  const limit = section === "overview" ? 4 : 12;
  const { rows } = await pool.query<FandomFeedItem>(`
    WITH page AS MATERIALIZED (
      SELECT id,group_name,spoiler FROM public.fandom_feed_index WHERE fandom=$1
      AND ($2::text IS NULL OR group_name=$2) AND ($3::uuid IS NULL OR id>$3)
      ORDER BY id LIMIT ($4::integer+1)
    ), visible AS (
      SELECT array(SELECT id FROM page WHERE NOT spoiler ORDER BY id LIMIT $4) AS ids
    )
    SELECT p.id,p.group_name AS "group",p.spoiler,c.card FROM page p
    LEFT JOIN (SELECT cards.* FROM visible v CROSS JOIN LATERAL public.read_fandom_cards($1,v.ids,false) cards) c USING(id)
    ORDER BY p.id`, [slug, group, after ?? null, limit]);
  return { rows: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1].id : null };
}

export async function revealFandomCard(pool: Pool, slug: string, id: string) {
  const { rows: [record] } = await pool.query<{ card: FandomFeedCard | null }>(
    "SELECT card FROM public.read_fandom_cards($1,ARRAY[$2::uuid],true)", [slug, id],
  );
  return record?.card ?? null;
}

export function fandomFollowed(db: AppDb, userId: string, id: string) {
  return withOwner(db, userId, async (tx) => Boolean(
    await tx.selectFrom("fandom_follow").select("community_id").where("user_id", "=", userId).where("community_id", "=", id).executeTakeFirst(),
  ));
}

export function changeFandomFollow(db: AppDb, userId: string, id: string, follow: boolean) {
  return withOwner(db, userId, async (tx) => {
    if (!follow) {
      await tx.deleteFrom("fandom_follow").where("user_id", "=", userId).where("community_id", "=", id).execute();
      return true;
    }
    const exists = await tx.selectFrom("fandom_catalog").select("id").where("id", "=", id).executeTakeFirst();
    if (!exists) return false;
    await tx.insertInto("fandom_follow").values({ user_id: userId, community_id: id })
      .onConflict((conflict) => conflict.columns(["user_id", "community_id"]).doNothing()).execute();
    return true;
  });
}
