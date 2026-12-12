export const MAX_TITLE = 300;
export const MAX_NOTE = 10_000;
export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 40;
export const MAX_COLLECTION_TITLE = 160;
export const MAX_COLLECTIONS = 5_000;
export const MAX_COLLECTION_DEPTH = 8;

export type BookmarkDto = {
  id: string;
  originalUrl: string;
  normalizedUrl: string;
  host: string;
  title: string | null;
  note: string | null;
  savedAt: string;
  updatedAt: string;
  collectionIds: string[];
  tags: string[];
};

export type FolderBookmark = BookmarkRevision & { title: string; host: string };
export type CollectionDto = { id: string; parentId: string | null; title: string; position: number; itemCount: number; preview?: FolderBookmark[] };
export type CollectionMove = {
  id: string; fromParentId: string | null; fromPosition: number; parentId: string | null;
  anchor: { id: string; side: "before" | "after" } | null;
};
export type LibraryPageData = { bookmarks: BookmarkDto[]; nextCursor: string | null };
export type LibrarySearch = { query: string; tag: string; collectionId: string | null };
export type TagDraft = { name: string; normalizedName: string };
export type LibraryBulkChange =
  | { kind: "add_collection" | "remove_collection"; collectionId: string }
  | { kind: "move_collection"; collectionId: string; sourceCollectionId: string }
  | { kind: "add_tags"; tags: TagDraft[] }
  | { kind: "delete" };

export type BookmarkPreview = {
  normalizedUrl: string;
  duplicate: boolean;
};

export type BookmarkRevision = Pick<BookmarkDto, "id" | "updatedAt">;
export type BookmarkActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; requestId: string };
