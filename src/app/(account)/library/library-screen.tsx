import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { publishedArchiveBookmarkUrl } from "../../../modules/archive/repository";
import { publishedCreatorBookmarkUrl } from "../../../modules/creators/repository";
import { directoryUrl } from "../../../modules/directory/input";
import { loadPublicResource } from "../../../modules/directory/pages";
import { listWatches } from "../../../modules/directory/watchlist";
import { collectionIdInput, decodeCursor } from "../../../modules/library/input";
import { listCollections } from "../../../modules/library/organization";
import { countBookmarks, listBookmarks, readBookmark } from "../../../modules/library/repository";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { LibraryWorkspace } from "./workspace";

export type LibrarySearchParams = Promise<{ cursor?: string | string[]; save?: string | string[]; resource?: string | string[];
  archive?: string | string[]; creator?: string | string[]; manage?: string | string[]; bookmark?: string | string[] }>;

export async function LibraryScreen({ collectionId, searchParams }: { collectionId?: string; searchParams: LibrarySearchParams }) {
  const settings = getAuthRuntime();
  if (!settings) redirect("/login");
  const session = await settings.auth.api.getSession({ headers: await headers() }).catch(() => undefined);
  if (session === null) redirect("/login");
  if (collectionId && !collectionIdInput.safeParse(collectionId).success) notFound();
  const { cursor: queryCursor, save, resource, archive, creator, manage, bookmark } = await searchParams;
  const bookmarkId = save !== "1" ? collectionIdInput.safeParse(bookmark).data : undefined;
  const cursor = typeof queryCursor === "string" ? decodeCursor(queryCursor) : null;
  const data = session && await Promise.all([
    listCollections(settings.db, session.user.id),
    listBookmarks(settings.db, session.user.id, cursor, { query: "", tag: "", collectionId: collectionId ?? null }),
    collectionId ? undefined : countBookmarks(settings.db, session.user.id).catch(() => undefined),
    collectionId ? undefined : listWatches(settings.db, session.user.id).then(({ rows }) =>
      rows.slice(0, 3).map(({ slug, title }) => ({ slug, title }))).catch(() => undefined),
    bookmarkId ? readBookmark(settings.db,session.user.id,bookmarkId).catch(() => null) : null,
  ]).catch(() => undefined);
  if (!data) return <>
    <h1 className="text-page font-semibold">Library</h1>
    <p>Your library is temporarily unavailable.</p>
  </>;

  const [collections, page, total, watches, detail] = data;
  const current = collections.find((collection) => collection.id === collectionId);
  if (collectionId && !current) notFound();
  let suggestedUrl: string | undefined;
  if (!current && save === "1") {
    if (typeof resource === "string") {
      const published = await loadPublicResource(resource);
      suggestedUrl = published ? directoryUrl(published.canonicalUrl)?.href : undefined;
    } else if (typeof archive === "string") {
      suggestedUrl = await publishedArchiveBookmarkUrl(settings.pool, settings.origin, archive).catch(() => undefined);
    } else if (typeof creator === "string") {
      suggestedUrl = await publishedCreatorBookmarkUrl(settings.pool, settings.origin, creator).catch(() => undefined);
    }
  }
  const editCollection = Boolean(current && manage === "edit");
  return <div className="liquid-library min-w-0">
    <LibraryWorkspace key={`${collectionId ?? "inbox"}:${cursor?.id ?? "first"}:${editCollection}:${bookmarkId ?? ""}`} initialPage={page}
      collections={collections} current={current} invalidCursor={queryCursor !== undefined && !cursor}
      total={total} watches={watches} editCollection={editCollection} initialBookmark={detail ?? undefined}
      suggestedUrl={suggestedUrl}
      cursor={cursor && typeof queryCursor === "string" ? queryCursor : undefined} />
  </div>;
}
