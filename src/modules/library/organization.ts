import { sql } from "kysely";
import { withOwner, type AppDb } from "../../db/database";
import { writeLibrary, type LibraryTransaction } from "./transactions";
import { MAX_COLLECTIONS, MAX_TAGS, type CollectionDto, type CollectionMove, type FolderBookmark, type TagDraft } from "./types";

export function listCollections(db: AppDb, owner: string) {
  return withOwner(db, owner, async (tx): Promise<CollectionDto[]> => tx.selectFrom("collection as c")
    .select(["c.id", "c.parent_id as parentId", "c.title", "c.position",
      sql<number>`(SELECT count(*)::int FROM public.collection_item i
        WHERE i.collection_id = c.id AND i.owner_id = ${owner})`.as("itemCount"),
      sql<FolderBookmark[]>`ARRAY(SELECT jsonb_build_object('id',b.id,'title',coalesce(b.title,u.host),
        'host',u.host,'updatedAt',to_char(b.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) FROM public.collection_item i
        JOIN public.bookmark b ON (b.id,b.owner_id)=(i.bookmark_id,i.owner_id)
        JOIN public.private_url u ON (u.id,u.owner_id)=(b.private_url_id,b.owner_id)
        WHERE i.collection_id=c.id AND i.owner_id=${owner} ORDER BY i.position,i.bookmark_id LIMIT 4)`.as("preview")])
    .where("c.owner_id", "=", owner).orderBy("c.position").orderBy("c.id").limit(MAX_COLLECTIONS).execute());
}

export function collectionChoices(db: AppDb, owner: string) {
  return withOwner(db,owner,(tx) => tx.selectFrom("collection").select(["id","title"])
    .where("owner_id","=",owner).orderBy("title").orderBy("id").limit(MAX_COLLECTIONS).execute());
}

export function ownedCollection(tx: LibraryTransaction, owner: string, id: string) {
  return tx.selectFrom("collection").select(["id", "parent_id", "position"]).where("owner_id", "=", owner)
    .where("id", "=", id).executeTakeFirst();
}

function collectionConstraint(error: unknown) {
  if (!error || typeof error !== "object" || !("constraint" in error)) return undefined;
  if (error.constraint === "collection_tree_cycle") return "cycle";
  if (error.constraint === "collection_tree_depth") return "depth";
}

function siblingPosition(tx: LibraryTransaction, owner: string, parentId: string | null) {
  let siblings = tx.selectFrom("collection")
    .select(sql<number>`coalesce(max(position), -1) + 1`.as("position")).where("owner_id", "=", owner);
  siblings = parentId ? siblings.where("parent_id", "=", parentId) : siblings.where("parent_id", "is", null);
  return siblings.executeTakeFirstOrThrow();
}

export async function saveCollection(db: AppDb, owner: string, input: { id: string | null; parentId: string | null; title: string }) {
  try {
    return await writeLibrary(db, owner, async (tx) => {
      if (input.parentId && !await ownedCollection(tx, owner, input.parentId)) return "missing";
      if (input.id) {
        const current = await ownedCollection(tx, owner, input.id);
        if (!current) return "missing";
        const move = current.parent_id !== input.parentId;
        const changes = move ? { parent_id: input.parentId, ...(await siblingPosition(tx, owner, input.parentId)) } : {};
        await tx.updateTable("collection").set({ title: input.title, ...changes })
          .where("owner_id", "=", owner).where("id", "=", input.id).execute();
      } else {
        const count = await tx.selectFrom("collection").select(sql<number>`count(*)::int`.as("total"))
          .where("owner_id", "=", owner).executeTakeFirstOrThrow();
        if (count.total >= MAX_COLLECTIONS) return "limit";
        const { position } = await siblingPosition(tx, owner, input.parentId);
        await tx.insertInto("collection").values({
          owner_id: owner, parent_id: input.parentId, title: input.title, position,
        }).execute();
      }
      return "saved";
    });
  } catch (error) {
    const rejected = collectionConstraint(error);
    if (rejected) return rejected;
    throw error;
  }
}

export async function moveCollection(db: AppDb, owner: string, input: CollectionMove) {
  try {
    return await writeLibrary(db, owner, async (tx) => {
      const source = await ownedCollection(tx, owner, input.id);
      if (!source || (input.parentId && !await ownedCollection(tx, owner, input.parentId))) return "missing";
      if (source.parent_id !== input.fromParentId || source.position !== input.fromPosition) return "stale";
      if (input.anchor?.id === source.id) return "stale";
      if (source.parent_id === input.parentId && !input.anchor) return "unchanged";

      const siblings = await tx.selectFrom("collection").select("id").where("owner_id", "=", owner)
        .where("parent_id", input.parentId === null ? "is" : "=", input.parentId)
        .orderBy("position").orderBy("id").execute();
      const ordered = siblings.map(({ id }) => id).filter((id) => id !== source.id);
      const anchor = input.anchor ? ordered.indexOf(input.anchor.id) : ordered.length;
      if (anchor < 0) return "stale";
      const position = anchor + (input.anchor?.side === "after" ? 1 : 0);
      ordered.splice(position, 0, source.id);
      if (source.parent_id === input.parentId && ordered.every((id, index) => id === siblings[index].id)) return "unchanged";

      if (source.parent_id !== input.parentId) {
        await tx.updateTable("collection").set({ parent_id: input.parentId, position })
          .where("owner_id", "=", owner).where("id", "=", source.id).execute();
      }
      await sql`
        UPDATE public.collection c SET position = s.ord::int - 1
        FROM unnest(${ordered}::uuid[]) WITH ORDINALITY AS s(id, ord)
        WHERE c.owner_id = ${owner} AND c.id = s.id AND c.position <> s.ord::int - 1
      `.execute(tx);
      return "moved";
    });
  } catch (error) {
    const rejected = collectionConstraint(error);
    if (rejected) return rejected;
    throw error;
  }
}

export function deleteCollection(db: AppDb, owner: string, id: string) {
  return writeLibrary(db, owner, async (tx) => {
    const nested = await tx.selectFrom("collection").select("id")
      .where("owner_id", "=", owner).where("parent_id", "=", id).limit(1).executeTakeFirst();
    if (nested) return "has_children";
    const result = await tx.deleteFrom("collection").where("owner_id", "=", owner).where("id", "=", id)
      .returning("id").executeTakeFirst();
    return result ? "deleted" : "missing";
  });
}

export function renameCollection(db: AppDb, owner: string, id: string, title: string) {
  return writeLibrary(db, owner, async (tx) => Boolean(await tx.updateTable("collection").set({ title })
    .where("owner_id", "=", owner).where("id", "=", id).returning("id").executeTakeFirst()));
}

export async function attachToCollection(tx: LibraryTransaction, owner: string, collectionId: string, ids: string[]) {
  const { position } = await tx.selectFrom("collection_item")
    .select(sql<number>`coalesce(max(position), -1) + 1`.as("position"))
    .where("owner_id", "=", owner).where("collection_id", "=", collectionId).executeTakeFirstOrThrow();
  await tx.insertInto("collection_item").values(ids.map((id, index) => ({
    owner_id: owner, collection_id: collectionId, bookmark_id: id, position: position + index,
  }))).onConflict((conflict) => conflict.columns(["collection_id", "bookmark_id"]).doNothing()).execute();
}

export async function applyBookmarkTags(tx: LibraryTransaction, owner: string, ids: string[], tags: TagDraft[], replace: boolean) {
  if (replace) {
    await tx.deleteFrom("bookmark_tag").where("owner_id", "=", owner).where("bookmark_id", "in", ids).execute();
  }
  if (!tags.length) return;
  await tx.insertInto("personal_tag").values(tags.map(({ name, normalizedName }) => ({
    owner_id: owner, name, normalized_name: normalizedName,
  }))).onConflict((conflict) => conflict.columns(["owner_id", "normalized_name"]).doNothing()).execute();
  const tagIds = await tx.selectFrom("personal_tag").select("id").where("owner_id", "=", owner)
    .where("normalized_name", "in", tags.map(({ normalizedName }) => normalizedName)).execute();
  await tx.insertInto("bookmark_tag").values(ids.flatMap((id) => tagIds.map((tag) => ({
    owner_id: owner, bookmark_id: id, tag_id: tag.id,
  })))).onConflict((conflict) => conflict.columns(["bookmark_id", "tag_id"]).doNothing()).execute();
}

export async function fitsTagLimit(tx: LibraryTransaction, owner: string, ids: string[], tags: TagDraft[]) {
  const additions = tags.map((tag) => tag.normalizedName);
  const existing = await tx.selectFrom("bookmark_tag as bt").innerJoin("personal_tag as t", (join) => join
    .onRef("bt.tag_id", "=", "t.id").onRef("bt.owner_id", "=", "t.owner_id"))
    .select(["bt.bookmark_id", "t.normalized_name"]).where("bt.owner_id", "=", owner)
    .where("bt.bookmark_id", "in", ids).execute();
  const byBookmark = new Map(ids.map((id) => [id, new Set(additions)]));
  for (const row of existing) byBookmark.get(row.bookmark_id)?.add(row.normalized_name);
  return [...byBookmark.values()].every((names) => names.size <= MAX_TAGS);
}
