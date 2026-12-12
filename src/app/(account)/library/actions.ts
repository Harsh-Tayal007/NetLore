"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AppDb } from "../../../db/database";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import {
  bulkInput, collectionIdInput, collectionInput, collectionMoveInput, decodeBulkRevisions, decodeCursor, draftInput,
  previewInput, revisionInput, searchInput,
} from "../../../modules/library/input";
import { deleteCollection, moveCollection, renameCollection, saveCollection } from "../../../modules/library/organization";
import { bulkChangeBookmarks, editBookmark, findDuplicate, listBookmarks, readBookmark, removeBookmark, saveBookmark } from "../../../modules/library/repository";
import type { BookmarkDto } from "../../../modules/library/types";
import { MAX_COLLECTIONS, MAX_TAGS, type BookmarkActionResult, type BookmarkPreview, type BookmarkRevision, type LibraryPageData } from "../../../modules/library/types";
import { normalizePrivateUrl } from "../../../shared/private-url";

function rejected(code: string, message: string) {
  return { ok: false, code, message, requestId: crypto.randomUUID() } as const;
}

function refreshLibrary() {
  revalidatePath("/library");
  revalidatePath("/library/collections/[id]", "page");
}

async function forLibraryOwner<T>(work: (db: AppDb, owner: string) => Promise<BookmarkActionResult<T>>) {
  try {
    const settings = getAuthRuntime();
    if (!settings) return rejected("UNAVAILABLE", "Your library is temporarily unavailable.");
    const request = await headers();
    if (request.get("origin") !== settings.origin) return rejected("INVALID_ORIGIN", "This request must come from NetLore.");
    const session = await settings.auth.api.getSession({ headers: request });
    if (!session) return rejected("UNAUTHENTICATED", "Sign in again to use your library.");
    return await work(settings.db, session.user.id);
  } catch {
    return rejected("UNAVAILABLE", "Your library is temporarily unavailable.");
  }
}

export async function openFolderBookmark(id: unknown) {
  return forLibraryOwner<BookmarkDto>(async (db, owner) => {
    const key = collectionIdInput.safeParse(id).data;
    const bookmark = key && await readBookmark(db, owner, key);
    return bookmark ? { ok: true, data: bookmark } : rejected("UNAVAILABLE", "This bookmark is unavailable.");
  });
}

export async function reviewBookmark(form: FormData) {
  return forLibraryOwner<BookmarkPreview>(async (db, owner) => {
    const input = previewInput.safeParse({ url: form.get("url"), id: form.get("id") ?? undefined });
    const url = input.success && normalizePrivateUrl(input.data.url);
    if (!url || !input.success) return rejected("INVALID_URL", "Enter a complete HTTP or HTTPS URL up to 4 KiB without credentials or whitespace.");
    const duplicate = await findDuplicate(db, owner, url.normalizedUrl, input.data.id);
    return { ok: true, data: { normalizedUrl: url.normalizedUrl, duplicate } };
  });
}

function writeError(outcome: "duplicate" | "missing" | "stale") {
  if (outcome === "duplicate") return rejected("DUPLICATE", "That link is already in your library.");
  if (outcome === "stale") return rejected("STALE", "This bookmark changed. Reopen it and try again.");
  return rejected("NOT_FOUND", "That bookmark or collection is unavailable.");
}

export async function storeBookmark(form: FormData) {
  return forLibraryOwner<BookmarkRevision>(async (db, owner) => {
    const input = draftInput.safeParse({
      url: form.get("url"), title: form.get("title"), note: form.get("note"),
      collectionId: form.get("collectionId") ?? undefined, tags: form.get("tags") ?? undefined,
    });
    if (!input.success) return rejected("INVALID_INPUT", "Check the URL, title, note, and tags.");
    const revision = form.has("id") || form.has("updatedAt")
      ? revisionInput.safeParse({ id: form.get("id"), updatedAt: form.get("updatedAt") })
      : undefined;
    if (revision?.success === false) return rejected("INVALID_INPUT", "Reopen the bookmark and try again.");
    const url = normalizePrivateUrl(input.data.url);
    if (!url) return rejected("INVALID_URL", "Enter a complete HTTP or HTTPS URL up to 4 KiB without credentials or whitespace.");
    const draft = { ...input.data, ...url };
    const result = revision
      ? await editBookmark(db, owner, revision.data, draft)
      : await saveBookmark(db, owner, draft);
    if (result.outcome !== "saved") return writeError(result.outcome);
    refreshLibrary();
    return { ok: true, data: result.revision };
  });
}

export async function deleteBookmark(form: FormData) {
  return forLibraryOwner<null>(async (db, owner) => {
    const input = revisionInput.safeParse({ id: form.get("id"), updatedAt: form.get("updatedAt") });
    if (!input.success) return rejected("INVALID_INPUT", "Reopen the bookmark and try again.");
    const result = await removeBookmark(db, owner, input.data);
    if (result !== "deleted") return writeError(result);
    refreshLibrary();
    return { ok: true, data: null };
  });
}

export async function searchLibrary(form: FormData) {
  return forLibraryOwner<LibraryPageData>(async (db, owner) => {
    const input = searchInput.safeParse({
      query: form.get("query"), tag: form.get("tag"),
      collectionId: form.get("collectionId"), cursor: form.get("cursor"),
    });
    if (!input.success) return rejected("INVALID_INPUT", "Check the search text and tag.");
    const cursor = input.data.cursor ? decodeCursor(input.data.cursor) : null;
    if (input.data.cursor && !cursor) return rejected("INVALID_INPUT", "Run the search again to refresh its pages.");
    return { ok: true, data: await listBookmarks(db, owner, cursor, input.data) };
  });
}

export async function storeCollection(form: FormData) {
  return forLibraryOwner<null>(async (db, owner) => {
    const input = collectionInput.safeParse({ id: form.get("id"), title: form.get("title"), parentId: form.get("parentId") });
    if (!input.success) return rejected("INVALID_INPUT", "Enter a collection name and choose a parent.");
    const result = await saveCollection(db, owner, input.data);
    if (result === "cycle") return rejected("INVALID_PARENT", "Choose a parent outside this collection and its descendants.");
    if (result === "depth") return rejected("INVALID_PARENT", "Collections can be nested up to eight levels.");
    if (result === "limit") return rejected("LIMIT", `This library supports up to ${MAX_COLLECTIONS.toLocaleString("en-US")} collections.`);
    if (result !== "saved") return rejected("NOT_FOUND", "That collection is unavailable.");
    refreshLibrary();
    return { ok: true, data: null };
  });
}

export async function removeCollection(form: FormData) {
  return forLibraryOwner<null>(async (db, owner) => {
    const id = collectionIdInput.safeParse(form.get("id"));
    if (!id.success) return rejected("INVALID_INPUT", "Reopen the collection and try again.");
    const result = await deleteCollection(db, owner, id.data);
    if (result === "has_children") return rejected("HAS_CHILDREN", "Move child collections before deleting this one.");
    if (result !== "deleted") return rejected("NOT_FOUND", "That collection is unavailable.");
    refreshLibrary();
    return { ok: true, data: null };
  });
}

export async function updateCollectionTitle(form: FormData) {
  return forLibraryOwner<null>(async (db, owner) => {
    const input = collectionInput.safeParse({ id: form.get("id"), title: form.get("title"), parentId: "" });
    if (!input.success || !input.data.id) return rejected("INVALID_INPUT", "Enter a collection name.");
    if (!await renameCollection(db, owner, input.data.id, input.data.title)) return rejected("NOT_FOUND", "That collection is unavailable.");
    refreshLibrary();
    return { ok: true, data: null };
  });
}

export async function relocateCollection(value: unknown) {
  return forLibraryOwner<{ changed: boolean }>(async (db, owner) => {
    const input = collectionMoveInput.safeParse(value);
    if (!input.success) return rejected("INVALID_INPUT", "Choose a valid folder and destination.");
    const result = await moveCollection(db, owner, input.data);
    if (result === "cycle") return rejected("INVALID_PARENT", "Choose a destination outside this folder and its descendants.");
    if (result === "depth") return rejected("INVALID_PARENT", "Collections can be nested up to eight levels.");
    if (result === "stale") return rejected("STALE", "The folder or destination changed. Try again with the refreshed tree.");
    if (result === "missing") return rejected("NOT_FOUND", "That folder or destination is unavailable.");
    if (result === "moved") refreshLibrary();
    return { ok: true, data: { changed: result === "moved" } };
  });
}

export async function applyBulkChange(form: FormData) {
  return forLibraryOwner<null>(async (db, owner) => {
    const change = bulkInput.safeParse({
      kind: form.get("kind"), collectionId: form.get("collectionId"), sourceCollectionId: form.get("sourceCollectionId"), tags: form.get("tags"),
    });
    const revisions = decodeBulkRevisions(form.get("revisions"));
    if (!change.success || !revisions) return rejected("INVALID_INPUT", "Select up to 100 bookmarks and check the action details.");
    const result = await bulkChangeBookmarks(db, owner, revisions, change.data);
    if (result === "invalid") return rejected("INVALID_INPUT", "Select up to 100 distinct bookmarks.");
    if (result === "tag_limit") return rejected("TAG_LIMIT", `Each bookmark can have up to ${MAX_TAGS} tags.`);
    if (result !== "changed") return writeError(result);
    refreshLibrary();
    return { ok: true, data: null };
  });
}
