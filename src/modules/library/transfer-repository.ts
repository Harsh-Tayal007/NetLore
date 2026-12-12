import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import type { AppDb } from "../../db/database";
import { normalizePrivateUrl } from "../../shared/private-url";
import { parseTags } from "./input";
import { writeLibrary, type LibraryTransaction } from "./transactions";
import {
  MAX_ROWS, type DuplicatePolicy, type ImportCounts, type TransferBundle, type TransferFormat,
} from "./transfer-data";
import { MAX_COLLECTIONS, MAX_TAGS } from "./types";

type ImportRequest = { hash: Buffer; format: TransferFormat; policy: DuplicatePolicy; bundle: TransferBundle };
export class TransferConflict extends Error {}

async function inChunks<T>(rows: T[], write: (chunk: T[]) => Promise<unknown>) {
  for (let offset = 0; offset < rows.length; offset += 500) await write(rows.slice(offset, offset + 500));
}

function incoming(bundle: TransferBundle) {
  return bundle.bookmarks.map((bookmark) => ({ ...bookmark, ...normalizePrivateUrl(bookmark.originalUrl)! }));
}

async function existingBookmarks(tx: LibraryTransaction, owner: string, rows: ReturnType<typeof incoming>) {
  if (!rows.length) return new Map<string, { id: string; title: string | null; note: string | null }>();
  const urls = JSON.stringify([...new Set(rows.map((row) => row.normalizedUrl))]);
  const matches = await tx.selectFrom(sql<{ normalized_url: string }>`jsonb_array_elements_text(${urls}::jsonb)`.as<"input">(sql`input(normalized_url)`))
    .innerJoin("private_url as url", (join) => join.on("url.owner_id", "=", owner)
      .on(sql<boolean>`url.normalized_hash = sha256(input.normalized_url::bytea)`)
      .onRef("url.normalized_url", "=", "input.normalized_url"))
    .innerJoin("bookmark as bookmark", (join) => join.onRef("bookmark.private_url_id", "=", "url.id").onRef("bookmark.owner_id", "=", "url.owner_id"))
    .select(["url.normalized_url", "bookmark.id", "bookmark.title", "bookmark.note"]).execute();
  return new Map(matches.map((row) => [row.normalized_url, row]));
}

function countDuplicates(rows: ReturnType<typeof incoming>, existing: Map<string, unknown>) {
  const seen = new Set(existing.keys());
  let duplicates = 0;
  for (const row of rows) {
    if (seen.has(row.normalizedUrl)) duplicates++;
    seen.add(row.normalizedUrl);
  }
  return duplicates;
}

export function previewImport(db: AppDb, owner: string, request: ImportRequest) {
  return writeLibrary(db, owner, async (tx) => {
    const rows = incoming(request.bundle);
    const duplicates = countDuplicates(rows, await existingBookmarks(tx, owner, rows));
    await tx.deleteFrom("import_batch").where("owner_id", "=", owner).where("expires_at", "<=", sql<Date>`now()`).execute();
    const id = randomUUID();
    await tx.insertInto("import_batch").values({
      owner_id: owner, id, file_hash: request.hash, format: request.format,
      duplicate_policy: request.policy, row_count: rows.length, duplicate_count: duplicates,
    }).execute();
    return { id, rows: rows.length, duplicates };
  });
}

async function importCollections(tx: LibraryTransaction, owner: string, bundle: TransferBundle) {
  const map = new Map<string, string>();
  if (!bundle.collections.length) return map;
  const current = await tx.selectFrom("collection").select(["id", "parent_id", "title", "position"])
    .where("owner_id", "=", owner).orderBy("position").orderBy("id").execute();
  const siblings = new Map<string, string[]>();
  for (const row of current) {
    const key = JSON.stringify([row.parent_id, row.title]);
    if (!siblings.has(key)) siblings.set(key, []);
    siblings.get(key)!.push(row.id);
  }
  const depths = new Map<string, number>();
  const levels = new Map<number, { owner_id: string; id: string; parent_id: string | null; title: string; position: number; created_at: Date }[]>();
  let count = current.length;
  const now = new Date();
  for (const folder of bundle.collections) {
    const parent = folder.parentId ? map.get(folder.parentId)! : null;
    const depth = folder.parentId ? depths.get(folder.parentId)! + 1 : 1;
    depths.set(folder.id, depth);
    const match = siblings.get(JSON.stringify([parent, folder.title]))?.shift();
    const id = match ?? randomUUID();
    map.set(folder.id, id);
    if (match) continue;
    if (++count > MAX_COLLECTIONS) throw new TransferConflict("Your library would exceed 5,000 collections.");
    if (!levels.has(depth)) levels.set(depth, []);
    levels.get(depth)!.push({
      owner_id: owner, id, parent_id: parent, title: folder.title, position: folder.position,
      created_at: folder.createdAt ? new Date(folder.createdAt) : now,
    });
  }
  for (const [, rows] of [...levels].sort(([a], [b]) => a - b)) {
    await inChunks(rows, (chunk) => tx.insertInto("collection").values(chunk).execute());
  }
  return map;
}

async function importTags(tx: LibraryTransaction, owner: string, bundle: TransferBundle, used: Set<string>) {
  const names = new Map(bundle.tags.filter(({ id }) => used.has(id)).map(({ id, name }) => [id, parseTags(name)![0]]));
  const distinct = [...new Map([...names.values()].map((tag) => [tag.normalizedName, tag])).values()];
  const resolved = new Map<string, string>();
  await inChunks(distinct, async (chunk) => {
    await tx.insertInto("personal_tag").values(chunk.map(({ name, normalizedName }) => ({ owner_id: owner, name, normalized_name: normalizedName })))
      .onConflict((conflict) => conflict.columns(["owner_id", "normalized_name"]).doNothing()).execute();
    const tags = await tx.selectFrom("personal_tag").select(["id", "normalized_name"]).where("owner_id", "=", owner)
      .where("normalized_name", "in", chunk.map((tag) => tag.normalizedName)).execute();
    for (const tag of tags) resolved.set(tag.normalized_name, tag.id);
  });
  return new Map([...names].map(([id, tag]) => [id, resolved.get(tag.normalizedName)!]));
}

async function writeImport(tx: LibraryTransaction, owner: string, request: ImportRequest): Promise<ImportCounts> {
  const rows = incoming(request.bundle);
  const existing = await existingBookmarks(tx, owner, rows);
  const grouped = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (request.policy === "skip" && existing.has(row.normalizedUrl)) continue;
    const first = grouped.get(row.normalizedUrl);
    if (!first) grouped.set(row.normalizedUrl, row);
    else if (request.policy === "merge") {
      first.title ??= row.title;
      first.note ??= row.note;
      first.memberships = first.memberships.concat(row.memberships);
      first.tagIds = [...new Set(first.tagIds.concat(row.tagIds))];
    }
  }
  const folders = await importCollections(tx, owner, request.bundle);
  const tags = await importTags(tx, owner, request.bundle, new Set([...grouped.values()].flatMap((row) => row.tagIds)));
  const entries = [...grouped.values()].map((row) => ({ row, existing: existing.get(row.normalizedUrl), id: randomUUID(), urlId: randomUUID() }));
  const created = entries.filter((entry) => !entry.existing);
  const now = new Date();
  await inChunks(created, async (chunk) => {
    await tx.insertInto("private_url").values(chunk.map(({ urlId, row }) => ({
      id: urlId, owner_id: owner, normalized_url: row.normalizedUrl, host: row.host,
    }))).execute();
    await tx.insertInto("bookmark").values(chunk.map(({ id, urlId, row }) => ({
      id, owner_id: owner, private_url_id: urlId, original_url: row.originalUrl,
      title: row.title, note: row.note, saved_at: row.savedAt ? new Date(row.savedAt) : now,
      updated_at: row.updatedAt ? new Date(row.updatedAt) : now,
    }))).execute();
  });
  const merged = entries.filter((entry) => entry.existing);
  const existingTags = new Map<string, Set<string>>();
  await inChunks(merged, async (chunk) => {
    const ids = chunk.map(({ existing }) => existing!.id);
    const links = await tx.selectFrom("bookmark_tag").select(["bookmark_id", "tag_id"])
      .where("owner_id", "=", owner).where("bookmark_id", "in", ids).execute();
    for (const link of links) {
      if (!existingTags.has(link.bookmark_id)) existingTags.set(link.bookmark_id, new Set());
      existingTags.get(link.bookmark_id)!.add(link.tag_id);
    }
  });
  const membershipRows = [];
  const tagRows = [];
  for (const entry of entries) {
    const id = entry.existing?.id ?? entry.id;
    for (const m of entry.row.memberships) membershipRows.push({
      owner_id: owner, bookmark_id: id, collection_id: folders.get(m.collectionId)!, position: m.position,
    });
    const combined = new Set([...existingTags.get(id) ?? [], ...entry.row.tagIds.map((ref) => tags.get(ref)!)]);
    if (combined.size > MAX_TAGS) throw new TransferConflict("Merging would give a bookmark more than 20 tags.");
    for (const tag of combined) tagRows.push({ owner_id: owner, bookmark_id: id, tag_id: tag });
  }
  // Advance the revision of every merged bookmark because its organization may have changed.
  await inChunks(merged, (chunk) => sql`UPDATE bookmark AS bookmark
    SET title = coalesce(bookmark.title, incoming.title), note = coalesce(bookmark.note, incoming.note),
        updated_at = greatest(clock_timestamp(), bookmark.updated_at + interval '1 millisecond')
    FROM jsonb_to_recordset(${JSON.stringify(chunk.map(({ existing, row }) => ({ id: existing!.id, title: row.title, note: row.note })))}::jsonb)
      AS incoming(id uuid, title text, note text)
    WHERE bookmark.owner_id = ${owner} AND bookmark.id = incoming.id`.execute(tx));
  await inChunks(membershipRows, (chunk) => tx.insertInto("collection_item").values(chunk).onConflict((conflict) => conflict.doNothing()).execute());
  await inChunks(tagRows, (chunk) => tx.insertInto("bookmark_tag").values(chunk).onConflict((conflict) => conflict.doNothing()).execute());
  return { rows: rows.length, duplicates: countDuplicates(rows, existing) };
}

export function commitImport(db: AppDb, owner: string, id: string, request: ImportRequest) {
  return writeLibrary(db, owner, async (tx) => {
    const batch = await tx.selectFrom("import_batch").selectAll().where("owner_id", "=", owner)
      .where("id", "=", id).where("expires_at", ">", sql<Date>`now()`).executeTakeFirst();
    if (!batch || !batch.file_hash.equals(request.hash) || request.policy !== batch.duplicate_policy || request.format !== batch.format) {
      throw new TransferConflict("This preview expired or does not match. Preview the current file again.");
    }
    if (batch.state === "committed") return { rows: batch.row_count, duplicates: batch.duplicate_count };
    const result = await writeImport(tx, owner, request);
    await tx.updateTable("import_batch").set({ state: "committed", duplicate_count: result.duplicates })
      .where("owner_id", "=", owner).where("id", "=", id).execute();
    return result;
  });
}

export function exportLibrary(db: AppDb, owner: string, format: TransferFormat): Promise<TransferBundle> {
  return writeLibrary(db, owner, (tx) => readLibraryExport(tx, owner, format));
}

export async function readLibraryExport(tx: LibraryTransaction, owner: string, format: TransferFormat): Promise<TransferBundle> {
    const bookmarks = await tx.selectFrom("bookmark").select(["id", "original_url", "title", "note", "saved_at", "updated_at"])
      .where("owner_id", "=", owner).orderBy("saved_at").orderBy("original_url").limit(MAX_ROWS + 1).execute();
    if (bookmarks.length > MAX_ROWS) throw new TransferConflict("This library exceeds the 5,000 bookmark export limit.");
    const folders = format === "csv" ? [] : await tx.selectFrom("collection").selectAll().where("owner_id", "=", owner)
      .orderBy("position").orderBy("title").orderBy("created_at").orderBy("id").execute();
    const memberships = format === "csv" ? [] : await tx.selectFrom("collection_item").select(["bookmark_id", "collection_id", "position"])
      .where("owner_id", "=", owner).orderBy("position").limit(150_001).execute();
    if (memberships.length > 150_000) throw new TransferConflict("This export exceeds the folder membership limit.");
    const tags = await tx.selectFrom("bookmark_tag as link").innerJoin("personal_tag as tag", (join) => join.onRef("tag.id", "=", "link.tag_id").onRef("tag.owner_id", "=", "link.owner_id"))
      .select(["link.bookmark_id", "tag.id", "tag.name"]).where("link.owner_id", "=", owner).orderBy("tag.normalized_name").execute();
    const folderIds = new Map(folders.map((row, index) => [row.id, `folder-${index + 1}`]));
    const tagIds = new Map<string, { id: string; name: string }>();
    const byBookmark = new Map(bookmarks.map((row) => [row.id, {
      originalUrl: row.original_url, title: row.title, note: row.note,
      savedAt: row.saved_at.toISOString(), updatedAt: row.updated_at.toISOString(),
      memberships: [] as TransferBundle["bookmarks"][number]["memberships"], tagIds: [] as string[],
    }]));
    for (const row of memberships) byBookmark.get(row.bookmark_id)!.memberships.push({ collectionId: folderIds.get(row.collection_id)!, position: row.position });
    for (const row of byBookmark.values()) {
      row.memberships.sort((a, b) => a.position - b.position || a.collectionId.localeCompare(b.collectionId));
    }
    for (const row of tags) {
      if (!tagIds.has(row.id)) tagIds.set(row.id, { id: `tag-${tagIds.size + 1}`, name: row.name });
      byBookmark.get(row.bookmark_id)!.tagIds.push(tagIds.get(row.id)!.id);
    }
    return { schemaVersion: 1, bookmarks: [...byBookmark.values()], tags: [...tagIds.values()], collections: folders.map((row) => ({
      id: folderIds.get(row.id)!, parentId: row.parent_id ? folderIds.get(row.parent_id)! : null,
      title: row.title, position: row.position, createdAt: row.created_at.toISOString(),
    })) };
}
