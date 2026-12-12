import { sql } from "kysely";
import { withOwner, type AppDb } from "../../db/database";
import type { normalizePrivateUrl } from "../../shared/private-url";
import { encodeCursor, type decodeCursor } from "./input";
import { applyBookmarkTags, attachToCollection, fitsTagLimit, ownedCollection } from "./organization";
import { writeLibrary, type LibraryTransaction as Tx } from "./transactions";
import type { BookmarkDto, BookmarkRevision, LibraryBulkChange, LibraryPageData, LibrarySearch, TagDraft } from "./types";

type PrivateUrl = NonNullable<ReturnType<typeof normalizePrivateUrl>>;
type Draft = PrivateUrl & Pick<BookmarkDto, "title" | "note"> & { collectionId?: string | null; tags?: TagDraft[] };
type WriteResult = { outcome: "saved"; revision: BookmarkRevision }
  | { outcome: "duplicate" | "missing" | "stale" };

export const BOOKMARK_PAGE_SIZE = 25;
const nextRevision = sql<Date>`greatest(clock_timestamp()::timestamptz(3), updated_at + interval '1 millisecond')`;

export function countBookmarks(db: AppDb, owner: string) {
  return withOwner(db, owner, async (tx) => {
    const row = await tx.selectFrom("bookmark").where("owner_id", "=", owner)
      .select(sql<number>`count(*)::int`.as("count")).executeTakeFirstOrThrow();
    return row.count;
  });
}

function bookmarkQuery(tx: Tx, owner: string) {
  return tx.selectFrom("bookmark")
    .innerJoin("private_url", (join) => join
      .onRef("private_url.id", "=", "bookmark.private_url_id")
      .onRef("private_url.owner_id", "=", "bookmark.owner_id"))
    .where("bookmark.owner_id", "=", owner)
    .where("private_url.owner_id", "=", owner);
}

function byNormalizedUrl(tx: Tx, owner: string, normalizedUrl: string) {
  return bookmarkQuery(tx, owner)
    .where("private_url.normalized_hash", "=", sql<Buffer>`sha256(${normalizedUrl}::text::bytea)`)
    .where("private_url.normalized_url", "=", normalizedUrl);
}

function bookmarkDetailsQuery(tx: Tx, owner: string) {
  return bookmarkQuery(tx, owner).select([
      "bookmark.id", "bookmark.original_url as originalUrl", "private_url.normalized_url as normalizedUrl",
      "private_url.host", "bookmark.title", "bookmark.note", "bookmark.saved_at as savedAt", "bookmark.updated_at as updatedAt",
      sql<string[]>`ARRAY(SELECT i.collection_id::text FROM public.collection_item i
        WHERE i.owner_id = ${owner} AND i.bookmark_id = bookmark.id ORDER BY i.collection_id)`.as("collectionIds"),
      sql<string[]>`ARRAY(SELECT t.name FROM public.bookmark_tag bt JOIN public.personal_tag t
        ON t.id = bt.tag_id AND t.owner_id = bt.owner_id
        WHERE bt.owner_id = ${owner} AND bt.bookmark_id = bookmark.id ORDER BY t.normalized_name)`.as("tags"),
  ]);
}

export function readBookmark(db: AppDb, owner: string, id: string) {
  return withOwner(db, owner, async (tx): Promise<BookmarkDto | null> => {
    const row = await bookmarkDetailsQuery(tx, owner).where("bookmark.id", "=", id).executeTakeFirst();
    return row ? { ...row, savedAt: row.savedAt.toISOString(), updatedAt: row.updatedAt.toISOString() } : null;
  });
}

export function listBookmarks(db: AppDb, owner: string, cursor: ReturnType<typeof decodeCursor>, search?: LibrarySearch) {
  return withOwner(db, owner, async (tx): Promise<LibraryPageData> => {
    let query = bookmarkDetailsQuery(tx, owner);
    if (search?.collectionId) {
      query = query.where(sql<boolean>`EXISTS (SELECT 1 FROM public.collection_item i
        WHERE i.owner_id = ${owner} AND i.collection_id = ${search.collectionId}::uuid AND i.bookmark_id = bookmark.id)`);
    }
    if (search?.query) {
      query = query.where(sql<boolean>`to_tsvector('simple', coalesce(bookmark.title, '') || ' ' || coalesce(bookmark.note, ''))
        @@ plainto_tsquery('simple', ${search.query})`);
    }
    if (search?.tag) {
      query = query.where(sql<boolean>`EXISTS (SELECT 1 FROM public.bookmark_tag bt JOIN public.personal_tag t
        ON t.id = bt.tag_id AND t.owner_id = bt.owner_id
        WHERE bt.owner_id = ${owner} AND bt.bookmark_id = bookmark.id AND t.normalized_name = ${search.tag})`);
    }
    if (cursor) {
      query = query.where(sql<boolean>`(bookmark.saved_at, bookmark.id) < (${cursor.savedAt}::timestamptz, ${cursor.id}::uuid)`);
    }
    const rows = await query.orderBy("bookmark.saved_at", "desc").orderBy("bookmark.id", "desc")
      .limit(BOOKMARK_PAGE_SIZE + 1).execute();
    const bookmarks: BookmarkDto[] = rows.slice(0, BOOKMARK_PAGE_SIZE).map(({ savedAt, updatedAt, ...row }) => ({
      ...row, savedAt: savedAt.toISOString(), updatedAt: updatedAt.toISOString(),
    }));
    const last = bookmarks.at(-1);
    return {
      bookmarks,
      nextCursor: last && rows.length > BOOKMARK_PAGE_SIZE ? encodeCursor(last.savedAt, last.id) : null,
    };
  });
}

export function findDuplicate(db: AppDb, owner: string, normalizedUrl: string, exceptId?: string) {
  return withOwner(db, owner, async (tx) => {
    let query = byNormalizedUrl(tx, owner, normalizedUrl).select("bookmark.id");
    if (exceptId) query = query.where("bookmark.id", "!=", exceptId);
    return Boolean(await query.executeTakeFirst());
  });
}

async function getOrInsertUrl(tx: Tx, owner: string, draft: PrivateUrl) {
  const existing = await tx.selectFrom("private_url").select("id")
    .where("owner_id", "=", owner)
    .where("normalized_hash", "=", sql<Buffer>`sha256(${draft.normalizedUrl}::text::bytea)`)
    .where("normalized_url", "=", draft.normalizedUrl).executeTakeFirst();
  if (existing) return existing.id;
  const row = await tx.insertInto("private_url").values({
    owner_id: owner, normalized_url: draft.normalizedUrl, host: draft.host,
  }).returning("id").executeTakeFirstOrThrow();
  return row.id;
}

function pruneUrls(tx: Tx, owner: string, ids: string[]) {
  return sql`
    DELETE FROM public.private_url u
    WHERE u.id = ANY(${ids}::uuid[]) AND u.owner_id = ${owner}
      AND NOT EXISTS (
        SELECT 1 FROM public.bookmark WHERE owner_id = ${owner} AND private_url_id = u.id
      )
  `.execute(tx);
}

function lockedBookmark(tx: Tx, owner: string, id: string) {
  return tx.selectFrom("bookmark").select(["private_url_id", "updated_at"])
    .where("id", "=", id).where("owner_id", "=", owner).forUpdate().executeTakeFirst();
}

export function saveBookmark(db: AppDb, owner: string, draft: Draft): Promise<WriteResult> {
  return writeLibrary(db, owner, async (tx) => {
    if (draft.collectionId && !await ownedCollection(tx, owner, draft.collectionId)) return { outcome: "missing" };
    const duplicate = await byNormalizedUrl(tx, owner, draft.normalizedUrl).select("bookmark.id").executeTakeFirst();
    if (duplicate) return { outcome: "duplicate" };
    const privateUrlId = await getOrInsertUrl(tx, owner, draft);
    const row = await tx.insertInto("bookmark").values({
      owner_id: owner, private_url_id: privateUrlId, original_url: draft.originalUrl, title: draft.title, note: draft.note,
    }).returning(["id", "updated_at"]).executeTakeFirstOrThrow();
    if (draft.collectionId) await attachToCollection(tx, owner, draft.collectionId, [row.id]);
    if (draft.tags) await applyBookmarkTags(tx, owner, [row.id], draft.tags, false);
    return { outcome: "saved", revision: { id: row.id, updatedAt: row.updated_at.toISOString() } };
  });
}

export function editBookmark(db: AppDb, owner: string, revision: BookmarkRevision, draft: Draft): Promise<WriteResult> {
  return writeLibrary(db, owner, async (tx) => {
    const current = await lockedBookmark(tx, owner, revision.id);
    if (!current) return { outcome: "missing" };
    if (current.updated_at.toISOString() !== revision.updatedAt) return { outcome: "stale" };
    if (draft.collectionId && !await ownedCollection(tx, owner, draft.collectionId)) return { outcome: "missing" };
    const duplicate = await byNormalizedUrl(tx, owner, draft.normalizedUrl).select("bookmark.id")
      .where("bookmark.id", "!=", revision.id).executeTakeFirst();
    if (duplicate) return { outcome: "duplicate" };
    const newUrlId = await getOrInsertUrl(tx, owner, draft);
    const row = await tx.updateTable("bookmark").set({
      private_url_id: newUrlId, original_url: draft.originalUrl, title: draft.title, note: draft.note,
      updated_at: nextRevision,
    }).where("id", "=", revision.id).where("owner_id", "=", owner)
      .returning(["id", "updated_at"]).executeTakeFirstOrThrow();
    if (newUrlId !== current.private_url_id) await pruneUrls(tx, owner, [current.private_url_id]);
    if (draft.collectionId) await attachToCollection(tx, owner, draft.collectionId, [row.id]);
    if (draft.tags) await applyBookmarkTags(tx, owner, [row.id], draft.tags, true);
    return { outcome: "saved", revision: { id: row.id, updatedAt: row.updated_at.toISOString() } };
  });
}

export function removeBookmark(db: AppDb, owner: string, revision: BookmarkRevision) {
  return writeLibrary(db, owner, async (tx) => {
    const current = await lockedBookmark(tx, owner, revision.id);
    if (!current) return "missing";
    if (current.updated_at.toISOString() !== revision.updatedAt) return "stale";
    await tx.deleteFrom("bookmark").where("id", "=", revision.id).where("owner_id", "=", owner).execute();
    await pruneUrls(tx, owner, [current.private_url_id]);
    return "deleted";
  });
}

export function bulkChangeBookmarks(db: AppDb, owner: string, revisions: BookmarkRevision[], change: LibraryBulkChange) {
  return writeLibrary(db, owner, async (tx) => {
    if (revisions.length < 1 || revisions.length > 100) return "invalid";
    const byId = new Map(revisions.map(({ id, updatedAt }) => [id, updatedAt]));
    if (byId.size !== revisions.length) return "invalid";
    const ids = [...byId.keys()];
    const selected = await tx.selectFrom("bookmark").select(["id", "updated_at", "private_url_id"])
      .where("owner_id", "=", owner).where("id", "in", ids).forUpdate().execute();
    if (selected.length !== ids.length) return "missing";
    if (selected.some((row) => row.updated_at.toISOString() !== byId.get(row.id))) return "stale";

    if (change.kind === "delete") {
      await tx.deleteFrom("bookmark").where("owner_id", "=", owner).where("id", "in", ids).execute();
      await pruneUrls(tx, owner, selected.map(({ private_url_id }) => private_url_id));
      return "changed";
    }
    if ("collectionId" in change) {
      if (!await ownedCollection(tx, owner, change.collectionId)) return "missing";
      if (change.kind === "add_collection") {
        await attachToCollection(tx, owner, change.collectionId, ids);
      } else {
        const sourceId = change.kind === "move_collection" ? change.sourceCollectionId : change.collectionId;
        if (change.kind === "move_collection") {
          if (change.collectionId === sourceId) return "invalid";
          if (!await ownedCollection(tx, owner, sourceId)) return "missing";
        }
        const source = await tx.selectFrom("collection_item").select("bookmark_id").where("owner_id", "=", owner)
          .where("collection_id", "=", sourceId).where("bookmark_id", "in", ids).execute();
        if (source.length !== ids.length) return "stale";
        if (change.kind === "move_collection") await attachToCollection(tx, owner, change.collectionId, ids);
        await tx.deleteFrom("collection_item").where("owner_id", "=", owner)
          .where("collection_id", "=", sourceId).where("bookmark_id", "in", ids).execute();
      }
    } else {
      if (!await fitsTagLimit(tx, owner, ids, change.tags)) return "tag_limit";
      await applyBookmarkTags(tx, owner, ids, change.tags, false);
    }
    await tx.updateTable("bookmark").set({ updated_at: nextRevision }).where("owner_id", "=", owner)
      .where("id", "in", ids).execute();
    return "changed";
  });
}
