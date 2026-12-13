import { z } from "zod";
import { MAX_URL_BYTES, normalizePrivateUrl } from "../../shared/private-url";
import { parseTags } from "./input";
import { MAX_COLLECTIONS, MAX_COLLECTION_TITLE, MAX_NOTE, MAX_TAG_LENGTH, MAX_TAGS, MAX_TITLE } from "./types";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Keep buffered requests and responses under the Hobby function payload cap.
export const transferMiB = () => process.env.VERCEL === "1" ? 4 : 5;
export const MAX_ROWS = 5000;
export const MAX_DEPTH = 8;
export const transferFormat = z.enum(["json", "csv", "html"]);
export type TransferFormat = z.infer<typeof transferFormat>;
export const formats = { json: "NetLore JSON", csv: "CSV", html: "Netscape bookmark HTML" } satisfies Record<TransferFormat, string>;
export const duplicatePolicy = z.enum(["skip", "merge"]);
export type DuplicatePolicy = z.infer<typeof duplicatePolicy>;
export type TransferIssue = { location: string; message: string };
export type ImportCounts = { rows: number; duplicates: number };

const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const date = z.iso.datetime({ precision: 3 }).nullable();
const position = z.int().min(0).max(2_147_483_647);
const text = (max: number) => z.string().min(1).max(max)
  .refine((value) => !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value), "Invalid text encoding");
const collection = z.strictObject({
  id, parentId: id.nullable(), title: text(MAX_COLLECTION_TITLE).refine((value) => !!value.trim()),
  position, createdAt: date,
});
const tag = z.strictObject({
  id, name: text(MAX_TAG_LENGTH).refine((name) => !name.includes(",") && parseTags(name)?.[0]?.name === name),
});
const bookmark = z.strictObject({
  originalUrl: text(MAX_URL_BYTES).refine((url) => !!normalizePrivateUrl(url), "Use an absolute HTTP or HTTPS URL without credentials"),
  title: text(MAX_TITLE).nullable(), note: text(MAX_NOTE).nullable(), savedAt: date, updatedAt: date,
  memberships: z.array(z.strictObject({ collectionId: id, position })).max(MAX_COLLECTIONS),
  tagIds: z.array(id).max(MAX_TAGS),
});
const bundleSchema = z.strictObject({
  schemaVersion: z.literal(1), collections: z.array(collection).max(MAX_COLLECTIONS),
  tags: z.array(tag).max(MAX_ROWS * MAX_TAGS), bookmarks: z.array(bookmark).max(MAX_ROWS),
});

export type TransferBundle = z.infer<typeof bundleSchema>;
export type TransferBookmark = TransferBundle["bookmarks"][number];
export type TransferCollection = TransferBundle["collections"][number];
export type TransferResult = { bundle: TransferBundle | null; rows: number; errors: number; issues: TransferIssue[] };

export function emptyBundle(): TransferBundle {
  return { schemaVersion: 1, collections: [], tags: [], bookmarks: [] };
}

export function blankBookmark(originalUrl: string): TransferBookmark {
  return { originalUrl, title: null, note: null, savedAt: null, updatedAt: null, memberships: [], tagIds: [] };
}

export function invalidTransfer(message: string): TransferResult {
  return { bundle: null, rows: 0, errors: 1, issues: [{ location: "File", message }] };
}

export function validateBundle(input: unknown): TransferResult {
  const raw = input as Partial<TransferBundle> | null;
  const rows = Array.isArray(raw?.bookmarks) ? raw.bookmarks.length : 0;
  if (rows > MAX_ROWS || (Array.isArray(raw?.collections) && raw.collections.length > MAX_COLLECTIONS)) {
    return invalidTransfer("The file exceeds the 5,000 bookmark or collection limit.");
  }
  const parsed = bundleSchema.safeParse(input);
  if (!parsed.success) return {
    bundle: null, rows, errors: parsed.error.issues.length,
    issues: parsed.error.issues.slice(0, 20).map(({ path }) => ({
      location: path.map((part) => typeof part === "number" ? part + 1 : String(part)).join(" / ") || "File",
      message: "Missing or invalid value for this field.",
    })),
  };

  const bundle = parsed.data;
  const issues: TransferIssue[] = [];
  let errors = 0;
  function issue(location: string, message: string) {
    errors++;
    if (issues.length < 20) issues.push({ location, message });
  }
  const collections = new Map(bundle.collections.map((row) => [row.id, row]));
  const tags = new Set(bundle.tags.map((row) => row.id));
  if (collections.size !== bundle.collections.length) issue("Collections", "Collection IDs must be unique.");
  if (tags.size !== bundle.tags.length) issue("Tags", "Tag IDs must be unique.");
  const depths = new Map<string, number>();
  bundle.collections.forEach((row, index) => {
    const seen = new Set<string>();
    let next: TransferCollection | undefined = row;
    while (next && !seen.has(next.id) && seen.size < MAX_DEPTH) {
      seen.add(next.id);
      if (next.parentId === null) {
        depths.set(row.id, seen.size);
        return;
      }
      next = collections.get(next.parentId);
    }
    issue(`Collection ${index + 1}`, "Folders must have known parents, no cycles, and at most eight levels.");
  });
  bundle.bookmarks.forEach((row, index) => {
    const ids = new Set(row.memberships.map(({ collectionId }) => collectionId));
    if (ids.size !== row.memberships.length || [...ids].some((id) => !collections.has(id))) {
      issue(`Bookmark ${index + 1}`, "Collection references must exist and be unique.");
    }
    if (row.tagIds.some((id) => !tags.has(id)) || new Set(row.tagIds).size !== row.tagIds.length) {
      issue(`Bookmark ${index + 1}`, "Tag references must exist and be unique.");
    }
  });
  bundle.collections.sort((a, b) => (depths.get(a.id) ?? 0) - (depths.get(b.id) ?? 0) || a.position - b.position);
  return { bundle: errors ? null : bundle, rows, errors, issues };
}

export function decodeTransfer(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  if (bytes.byteLength > MAX_FILE_BYTES) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
