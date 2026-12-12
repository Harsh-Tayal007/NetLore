import { z } from "zod";
import { MAX_URL_BYTES } from "../../shared/private-url";
import { MAX_COLLECTION_TITLE, MAX_NOTE, MAX_TAG_LENGTH, MAX_TAGS, MAX_TITLE, type CollectionMove, type TagDraft } from "./types";

const withoutNull = (text: string) => !text.includes("\0");
const uuid = z.uuid();
const nullableId = z.union([z.literal(""), uuid]).transform((value) => value || null);

export function parseTags(value: string): TagDraft[] | null {
  const tags = new Map<string, TagDraft>();
  for (const raw of value.split(",")) {
    const name = raw.trim();
    if (!name) continue;
    const normalizedName = name.normalize("NFKC").trim().toLowerCase();
    if (!normalizedName || name.length > MAX_TAG_LENGTH || normalizedName.length > 80 || /\p{Cc}/u.test(name)) return null;
    if (!tags.has(normalizedName)) tags.set(normalizedName, { name, normalizedName });
    if (tags.size > MAX_TAGS) return null;
  }
  return [...tags.values()];
}

const tagList = z.string().max(1_000).transform((value, ctx) => {
  const tags = parseTags(value);
  if (tags) return tags;
  ctx.addIssue({ code: "custom", message: "Invalid tags" });
  return z.NEVER;
});

const bookmarkFields = {
  url: z.string().min(1).max(MAX_URL_BYTES),
  title: z.string().max(MAX_TITLE).refine(withoutNull).transform((text) => text.trim() || null),
  note: z.string().max(MAX_NOTE).refine(withoutNull).transform((text) => text.trim() ? text : null),
  collectionId: nullableId.optional(),
  tags: tagList.optional(),
};
const revisionFields = {
  id: z.uuid(),
  updatedAt: z.iso.datetime({ precision: 3 }),
};

export const previewInput = z.object({ url: bookmarkFields.url, id: revisionFields.id.optional() });
export const draftInput = z.object(bookmarkFields);
export const revisionInput = z.object(revisionFields);
export const collectionInput = z.object({
  id: nullableId, parentId: nullableId,
  title: z.string().trim().min(1).max(MAX_COLLECTION_TITLE).refine(withoutNull),
});
export const collectionIdInput = uuid;
export const collectionMoveInput: z.ZodType<CollectionMove> = z.object({
  id: uuid, fromParentId: uuid.nullable(), fromPosition: z.int().min(0).max(2_147_483_647),
  parentId: uuid.nullable(), anchor: z.object({ id: uuid, side: z.enum(["before", "after"]) }).nullable(),
});
export const searchInput = z.object({
  query: z.string().trim().max(200).refine(withoutNull),
  tag: z.string().trim().max(MAX_TAG_LENGTH).refine((value) => !value.includes(",")).pipe(tagList)
    .transform((tags) => tags[0]?.normalizedName ?? ""),
  collectionId: nullableId,
  cursor: z.string().max(160),
});
export const bulkInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add_collection"), collectionId: uuid }),
  z.object({ kind: z.literal("remove_collection"), collectionId: uuid }),
  z.object({ kind: z.literal("move_collection"), collectionId: uuid, sourceCollectionId: uuid }),
  z.object({ kind: z.literal("add_tags"), tags: tagList.refine((tags) => tags.length > 0) }),
  z.object({ kind: z.literal("delete") }),
]);
const bulkRevisions = z.array(revisionInput).min(1).max(100)
  .refine((items) => new Set(items.map(({ id }) => id)).size === items.length);

export function decodeBulkRevisions(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || value.length > 12_000) return null;
  try {
    const parsed = bulkRevisions.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
const cursorInput = z.tuple([z.iso.datetime({ precision: 3 }), z.uuid()]);

export function decodeCursor(encoded: string) {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(encoded)) return null;
  try {
    const parsed = cursorInput.safeParse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    return parsed.success ? { savedAt: parsed.data[0], id: parsed.data[1] } : null;
  } catch {
    return null;
  }
}

export function encodeCursor(savedAt: string, id: string) {
  return Buffer.from(JSON.stringify([savedAt, id])).toString("base64url");
}
