"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties, type FormEvent } from "react";
import { isSearchShortcut, searchShortcut } from "../../../components/search-shortcut";
import { Button, IconButton } from "../../../components/ui/button";
import { Disclosure } from "../../../components/ui/disclosure";
import { DocHelp } from "../../../components/ui/doc-help";
import { EmptyState } from "../../../components/ui/empty-state";
import { EdgeGlow } from "../../../components/ui/edge-glow";
import { EvidenceHost } from "../../../components/ui/evidence-host";
import { Icon } from "../../../components/ui/icon";
import { InfoTip } from "../../../components/ui/info-tip";
import { KeyboardShortcut } from "../../../components/ui/keyboard-shortcut";
import { collectionHierarchy, collectionHref, folderSource, type BookmarkSource, type DragSource, type DropOperation } from "../../../modules/library/hierarchy";
import { MAX_TAG_LENGTH, type BookmarkDto, type CollectionDto, type LibraryPageData } from "../../../modules/library/types";
import { applyBulkChange, openFolderBookmark, relocateCollection, searchLibrary } from "./actions";
import { BookmarkEditor } from "./bookmark-editor";
import { BookmarkIdentity } from "./bookmark-identity";
import { CollectionEditor, MoveDialog } from "./collection-dialogs";
import { CollectionOverview, LibraryBreadcrumbs } from "./collection-overview";
import { CollectionMenu, CollectionPanel, type CollectionCommandHandler } from "./collection-panel";
import { LibraryDrag, LibraryDragHandle } from "./library-drag";
import { LibraryView, useLibraryLayout } from "./library-view";
import { RailSeparator } from "./rail-separator";
import { rememberFolderExpansion, rememberRailWidth, useExpandedFolders, useRailWidth } from "./sidebar-preferences";

type Filters = { query: string; tag: string };
const desktopMedia = "(min-width: 48rem)";
const isDesktop = () => window.matchMedia(desktopMedia).matches;

function subscribeDesktop(notify: () => void) {
  const media = window.matchMedia(desktopMedia);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function LibraryWorkspace({ initialPage, collections, current, cursor, invalidCursor, suggestedUrl, total, watches, editCollection, initialBookmark }: {
  initialPage: LibraryPageData; collections: CollectionDto[]; current?: CollectionDto; cursor?: string; invalidCursor: boolean;
  suggestedUrl?: string; total?: number; watches?: { slug: string | null; title: string | null }[]; editCollection?: boolean; initialBookmark?: BookmarkDto;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const quickSave = !current && params?.get("save") === "1";
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [dateRange, setDateRange] = useState({ from: "", to: "" });
  const [dateError, setDateError] = useState(false);
  const [search, setSearch] = useState<{ filters: Filters; page: LibraryPageData; cursor: string }>();
  const [selected, setSelected] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [operation, setOperation] = useState("add_tags");
  const [message, setMessage] = useState("");
  const [organizationNotice, setOrganizationNotice] = useState("");
  useEffect(() => {
    if (!organizationNotice) return;
    const timer = window.setTimeout(() => setOrganizationNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [organizationNotice]);
  const [folderBookmark, setFolderBookmark] = useState(initialBookmark);
  const [pending, transition] = useTransition();
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [collectionsCollapsed, setCollectionsCollapsed] = useState(false);
  const rememberedWidth = useRailWidth();
  const [resizingWidth, setResizingWidth] = useState<number | null>(null);
  const [closedFolders, setClosedFolders] = useState<Set<string>>(() => new Set());
  const expandedFolders = useExpandedFolders();
  const tree = useMemo(() => collectionHierarchy(collections), [collections]);
  const parentId = current?.parentId ?? null;
  const trail = tree.trail(current?.id ?? null);
  const expanded = new Set([...expandedFolders.split(" ").filter(Boolean), ...tree.trail(parentId).map(({ id }) => id)]);
  for (const id of closedFolders) expanded.delete(id);
  const [editor, setEditor] = useState<{ mode: "new" | "rename" | "delete"; folder: CollectionDto | null } | null>(
    () => editCollection && current ? { mode: "rename", folder: current } : null,
  );
  const [moveSource, setMoveSource] = useState<DragSource | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const organizingRef = useRef(false);
  const [order, setOrder] = useState<"newest" | "oldest" | "title">("newest");
  const layout = useLibraryLayout();
  const desktopCollections = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const commandOpener = useRef<HTMLElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const filterPanel = useRef<HTMLFormElement>(null);
  const filterId = useId();
  const dateErrorId = useId();
  const collectionsId = useId();
  const page = search?.page ?? initialPage;
  const dated = Boolean(dateRange.from || dateRange.to);
  const filteredBookmarks = dated ? page.bookmarks.filter(({ savedAt }) => {
    const day = savedAt.slice(0, 10);
    return (!dateRange.from || day >= dateRange.from) && (!dateRange.to || day <= dateRange.to);
  }) : page.bookmarks;
  const visibleBookmarks = order === "oldest" ? filteredBookmarks.toReversed() : order === "title"
    ? filteredBookmarks.toSorted((a, b) => (a.title ?? a.host).localeCompare(b.title ?? b.host))
    : filteredBookmarks;
  const selection = visibleBookmarks.filter((bookmark) => selected.includes(bookmark.id));
  const path = collectionHref(current?.id ?? null);
  const collectionNames = useMemo(() => new Map(collections.map(({ id, title }) => [id, title])), [collections]);
  const busy = pending || organizing;
  const railWidth = resizingWidth ?? rememberedWidth;

  const toggleFolder = useCallback((id: string, open: boolean) => {
    rememberFolderExpansion(id, open);
    setClosedFolders((existing) => {
      if (existing.has(id) !== open) return existing;
      const next = new Set(existing);
      if (open) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const expandFolder = useCallback((id: string) => toggleFolder(id, true), [toggleFolder]);

  useEffect(() => {
    const media = window.matchMedia(desktopMedia);
    function closeDrawer(event: MediaQueryListEvent) {
      if (event.matches) setCollectionsOpen(false);
    }
    media.addEventListener("change", closeDrawer);
    return () => media.removeEventListener("change", closeDrawer);
  }, []);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const input = searchField.current;
      if (!input || input.disabled || !isSearchShortcut(event)) return;
      event.preventDefault();
      input.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  async function loadSearch(filters: Filters, nextCursor: string) {
    const form = new FormData();
    form.set("query", filters.query);
    form.set("tag", filters.tag);
    form.set("collectionId", current?.id ?? "");
    form.set("cursor", nextCursor);
    const result = await searchLibrary(form);
    if (result.ok) setSearch({ filters, page: result.data, cursor: nextCursor });
    else setMessage(result.message);
  }

  function runSearch(filters: Filters, nextCursor = "") {
    setSelected([]);
    setMessage("");
    transition(async () => {
      try { await loadSearch(filters, nextCursor); }
      catch { setMessage("Could not reach NetLore. Try again."); }
    });
  }

  function clearSearch() {
    setQuery("");
    setTag("");
    setDateRange({ from: "", to: "" });
    setDateError(false);
    filterPanel.current?.reset();
    setSearch(undefined);
    setSelected([]);
    setMessage("");
  }

  function changed(notice?: string) {
    setSelected([]);
    if (notice) setMessage(notice);
    if (search) transition(async () => {
      try { await loadSearch(search.filters, ""); }
      catch { setMessage("Saved changes. Reload search results to see them."); }
    });
  }

  const manageCollection: CollectionCommandHandler = (mode, folder, opener) => {
    if (busy) return;
    commandOpener.current = opener;
    if (mode === "move" && folder) setMoveSource(folderSource(folder));
    else if (mode !== "move") setEditor({ mode, folder });
  };

  function bookmarkSource(items: BookmarkDto[]): BookmarkSource {
    return {
      kind: "bookmarks", revisions: items.map(({ id, updatedAt }) => ({ id, updatedAt })), from: current?.id ?? null,
      label: items.length === 1 ? items[0].title ?? items[0].host : `${items.length} bookmarks`,
    };
  }

  function openBookmarkMove(items: BookmarkDto[], opener: HTMLElement | null, mode?: "add" | "move") {
    if (busy || !items.length) return;
    commandOpener.current = opener;
    const source = bookmarkSource(items);
    setMoveSource(mode === "add" ? { ...source, from: null } : source);
  }

  function closeCommand() {
    setEditor(null);
    setMoveSource(null);
    if (editCollection && params?.has("manage")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("manage");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    requestAnimationFrame(() => {
      const opener = commandOpener.current;
      if (opener?.isConnected && opener.getClientRects().length) opener.focus();
      else titleRef.current?.focus();
      commandOpener.current = null;
    });
  }

  async function applyOrganization(operation: DropOperation): Promise<string | null> {
    if (organizingRef.current || pending) return "Wait for the current Library action to finish.";
    organizingRef.current = true;
    setOrganizing(true);
    setMessage("");
    setOrganizationNotice("");
    try {
      if (operation.kind === "folder") {
        const result = await relocateCollection(operation.value);
        if (!result.ok) {
          if (result.code === "STALE" || result.code === "NOT_FOUND") router.refresh();
          return result.message;
        }
        if (result.data.changed) setOrganizationNotice("Collection moved.");
      } else {
        const form = new FormData();
        form.set("kind", operation.sourceCollectionId ? "move_collection" : "add_collection");
        form.set("collectionId", operation.collectionId);
        if (operation.sourceCollectionId) form.set("sourceCollectionId", operation.sourceCollectionId);
        form.set("revisions", JSON.stringify(operation.revisions));
        const result = await applyBulkChange(form);
        if (!result.ok) {
          if (result.code === "STALE" || result.code === "NOT_FOUND") {
            router.refresh();
            if (search) await loadSearch(search.filters, "");
          }
          return result.message;
        }
        changed();
        setOrganizationNotice(operation.sourceCollectionId ? "Bookmark membership moved." : "Bookmarks are in the destination collection.");
      }
      return null;
    } catch {
      router.refresh();
      return "Could not confirm the change. Check the refreshed Library before trying again.";
    } finally {
      organizingRef.current = false;
      setOrganizing(false);
    }
  }

  function treePanel(onNavigate?: () => void) {
    return <CollectionPanel tree={tree} active={current?.id} expanded={expanded} busy={busy}
      onCommand={(command, folder, opener) => {
        if (onNavigate) onNavigate();
        manageCollection(command, folder, opener);
      }} onToggle={toggleFolder} onNavigate={onNavigate} />;
  }

  function collectionEdited() {
    if (!editor) return;
    const { mode, folder } = editor;
    closeCommand();
    if (mode === "delete" && folder?.id === current?.id && folder) {
      router.replace(collectionHref(folder.parentId));
    } else {
      setMessage(mode === "delete" ? "Collection deleted." : mode === "rename" ? "Collection renamed." : "Collection created.");
    }
  }

  function dismissQuickSave() {
    const url = new URL(window.location.href);
    url.searchParams.delete("save");
    url.searchParams.delete("resource");
    url.searchParams.delete("archive");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim() && !tag.trim()) {
      setSearch(undefined);
      setSelected([]);
      setMessage("");
    } else runSearch({ query, tag });
  }

  function toggleSelection() {
    setSelecting(!selecting);
    setSelected([]);
  }

  function bulk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection.length || busy) return;
    const form = new FormData(event.currentTarget);
    form.set("revisions", JSON.stringify(selection.map(({ id, updatedAt }) => ({ id, updatedAt }))));
    setMessage("");
    transition(async () => {
      try {
        const result = await applyBulkChange(form);
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        setSelected([]);
        setMessage(`Action applied to ${selection.length} ${selection.length === 1 ? "bookmark" : "bookmarks"}.`);
        if (search) await loadSearch(search.filters, "");
      } catch {
        setMessage("Could not reach NetLore. Try again.");
      }
    });
  }

  return (
    <LibraryDrag tree={tree} busy={busy} onExpand={expandFolder} onFeedback={setMessage} onDrop={(operation) => {
      void applyOrganization(operation).then((problem) => { if (problem) setMessage(problem); });
    }}>
      <p role="status" className={organizationNotice ? "library-notice library-organization-notice" : "sr-only"}>{organizationNotice}</p>
      <header className="library-heading">
        <LibraryBreadcrumbs trail={trail} />
        <div className="library-heading-row">
          <div className="library-heading-title">
            <Icon name={current ? "folder" : "library"} size={25} />
            <h1 ref={titleRef} tabIndex={-1} className="font-display text-page font-semibold wrap-anywhere">{current?.title ?? "Library"}</h1>
            <InfoTip topic="library.overview" />
          </div>
          <div className="library-heading-actions">
            {current && <Link className="button button--compact" href={`/library/shares?collection=${current.id}`} prefetch={false}><Icon name="share" size={16} />Share collection</Link>}
            <CollectionMenu folder={current ?? null} busy={busy} onCommand={manageCollection} />
            <Dialog.Root open={collectionsOpen && !desktop} onOpenChange={setCollectionsOpen}>
              <Dialog.Trigger asChild><IconButton className="md:hidden" icon="sidebar" label="Open collection tree" /></Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog-panel library-drawer space-y-3" onCloseAutoFocus={(event) => {
                  if (commandOpener.current) event.preventDefault();
                  else if (isDesktop()) { event.preventDefault(); desktopCollections.current?.focus(); }
                }}>
                  <div className="flex items-center justify-between gap-3">
                    <Dialog.Title className="text-section font-display font-semibold">Collections</Dialog.Title>
                    <Dialog.Close asChild><IconButton icon="close" label="Close collection tree" /></Dialog.Close>
                  </div>
                  <Dialog.Description className="sr-only">Open a folder or choose a collection action.</Dialog.Description>
                  {treePanel(() => setCollectionsOpen(false))}
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        </div>
        <p className="text-meta text-ink-muted">{current
          ? `${current.itemCount} ${current.itemCount === 1 ? "bookmark" : "bookmarks"} · ${tree.children(current.id).length} subfolders`
          : `${total === undefined ? "Bookmark count unavailable" : `${total} saved bookmarks`} · ${collections.length} collections`}</p>
      </header>
      <div className="library-layout library-layout--hierarchy" data-collapsed={collectionsCollapsed || undefined}
        style={{ "--library-rail-width": `${railWidth}px` } as CSSProperties}>
        <aside className="hidden min-w-0 md:block">
          <div className="library-rail">
            <div className="flex items-center gap-1">
              <IconButton ref={desktopCollections} icon="sidebar" label={collectionsCollapsed ? "Show collections" : "Hide collections"}
                aria-expanded={!collectionsCollapsed} aria-controls={collectionsId} onClick={() => setCollectionsCollapsed(!collectionsCollapsed)} />
              {!collectionsCollapsed && <h2 className="font-semibold">Collections</h2>}
            </div>
            <div id={collectionsId} hidden={collectionsCollapsed}>{treePanel()}</div>
          </div>
        </aside>
        {!collectionsCollapsed && <RailSeparator controls={collectionsId} width={railWidth} onResize={setResizingWidth}
          onCommit={(value) => { rememberRailWidth(value); setResizingWidth(null); }} />}
        <section className="min-w-0 space-y-3" aria-labelledby="bookmarks-heading">
          <CollectionOverview tree={tree} parentId={current?.id ?? null} onCommand={manageCollection} busy={busy} onBookmark={(id) => {
            transition(async () => {
              const result = await openFolderBookmark(id);
              if (result.ok) setFolderBookmark(result.data);
              else setMessage(result.message);
            });
          }} />
          {folderBookmark && <BookmarkEditor key={folderBookmark.id} bookmark={folderBookmark} collections={collections}
            initialDetails onDetailsClose={() => {
              setFolderBookmark(undefined);
              if (params?.has("bookmark")) router.replace(path,{ scroll:false });
            }} onChanged={changed} />}
          <EdgeGlow><div className="library-toolbar library-toolbar--compact">
            <form method="post" role="search" aria-label="Library" className="library-toolbar-search flex items-center gap-2" onSubmit={submitSearch}>
              <label htmlFor="library-query" className="sr-only">Search titles and notes</label>
              <div className="relative min-w-0 flex-1">
                <input ref={searchField} id="library-query" name="query" type="search" aria-keyshortcuts={searchShortcut} className="input lg:pr-16"
                  placeholder="Search titles and notes" maxLength={200} value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)} disabled={busy} />
                <KeyboardShortcut className="pointer-events-none absolute inset-y-0 right-2 my-auto h-fit max-lg:hidden">{searchShortcut}</KeyboardShortcut>
              </div>
              <IconButton type="submit" icon="search" label="Search library" disabled={busy} />
            </form>
            <IconButton icon="filter" label="Filters" className="library-filter-trigger" popoverTarget={filterId} disabled={busy} />
            <label className="library-sort-control"><span className="sr-only">Sort this page</span>
              <select className="input" value={order} onChange={(event) => {
                const value = event.currentTarget.value;
                setOrder(value === "oldest" || value === "title" ? value : "newest");
              }}>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="title">Title</option>
              </select>
            </label>
            <LibraryView layout={layout} />
            <div className="library-toolbar-save"><BookmarkEditor collections={collections} activeCollection={current?.id} onChanged={changed}
              quickSave={quickSave} suggestedUrl={suggestedUrl} onQuickSaveDismiss={dismissQuickSave} /></div>
            <Menu.Root>
              <Menu.Trigger asChild><IconButton icon="more" label="Library actions" /></Menu.Trigger>
              <Menu.Portal><Menu.Content className="site-menu" align="end" sideOffset={5} collisionPadding={12}>
                <Menu.Item className="site-menu-item" onSelect={toggleSelection} disabled={busy}>
                  {selecting ? "Done selecting" : "Select bookmarks"}
                </Menu.Item>
                <Menu.Item className="site-menu-item" asChild><Link href="/library/import" prefetch={false}>Import and export</Link></Menu.Item>
                <Menu.Item className="site-menu-item" asChild><Link href="/account/watchlist" prefetch={false}>Watchlist</Link></Menu.Item>
                <Menu.Item className="site-menu-item" asChild><Link href="/docs/library#search">Library help</Link></Menu.Item>
              </Menu.Content></Menu.Portal>
            </Menu.Root>
          </div></EdgeGlow>
          <form ref={filterPanel} id={filterId} popover="auto" aria-label="Library filters" className="library-filter space-y-3" onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const appliedTag = String(values.get("tag") ?? "");
            const from = String(values.get("from") ?? "");
            const to = String(values.get("to") ?? "");
            if (from && to && from > to) {
              setDateError(true);
              return;
            }
            setDateError(false);
            setTag(appliedTag);
            setDateRange({ from, to });
            filterPanel.current?.hidePopover();
            if (query.trim() || appliedTag.trim()) runSearch({ query, tag: appliedTag });
            else {
              setSearch(undefined);
              setSelected([]);
              setMessage("");
            }
          }}>
            <label className="grid gap-1">Tag<input className="input" name="tag" maxLength={MAX_TAG_LENGTH} /></label>
            <fieldset className="space-y-2" onInput={() => setDateError(false)}>
              <legend className="text-meta text-ink-muted">Saved date on this page (UTC)</legend>
              <label className="grid gap-1">From<input className="input" name="from" type="date" max="9999-12-31" /></label>
              <label className="grid gap-1">Through<input className="input" name="to" type="date" max="9999-12-31"
                aria-invalid={dateError || undefined} aria-describedby={dateError ? dateErrorId : undefined} /></label>
            </fieldset>
            {dateError && <p id={dateErrorId} className="text-meta text-bad" role="alert">Enter an end date on or after the start date.</p>}
            <div className="flex flex-wrap gap-2">
              <Button kind="primary" type="submit">Apply filters</Button>
              <Button kind="ghost" popoverTarget={filterId} popoverTargetAction="hide">Close</Button>
            </div>
          </form>
          {(search || dated) && <div className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">
            {search?.filters.tag && <span className="wrap-anywhere">Tag {search.filters.tag}</span>}
            {dated && <span>Saved on this page {dateRange.from && `from ${dateRange.from} `}{dateRange.to && `through ${dateRange.to}`}</span>}
            <Button kind="ghost" onClick={clearSearch} disabled={busy}>Clear search and filters</Button>
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="bookmarks-heading" className="text-section font-semibold">
              {search ? "Search results" : current ? "Bookmarks" : cursor ? "Inbox" : "Recently saved"}
            </h2>
          </div>
          {invalidCursor && !search && <p className="text-ink-muted">This page link is invalid. Showing the newest bookmarks.</p>}
          {selecting && <div className="library-selection-bar" role="group" aria-label="Bookmark selection">
            <span className="font-medium">{selection.length} selected</span><InfoTip topic="library.bulk-actions" />
            {visibleBookmarks.length > 0 && <Button kind="ghost" disabled={busy} onClick={() =>
              setSelected(selection.length === visibleBookmarks.length ? [] : visibleBookmarks.map(({ id }) => id))
            }>{selection.length === visibleBookmarks.length ? "Clear selection" : "Select page"}</Button>}
            {selection.length > 0 && collections.length > Number(Boolean(current)) && <Button disabled={busy}
              onClick={(event) => openBookmarkMove(selection, event.currentTarget)}>Organize selection</Button>}
            {!!selection.length && selection.length <= 30 && <Link className="button button--compact"
              href={`/library/shares?bookmarks=${selection.map(({ id }) => id).join(",")}`} prefetch={false}>
              <Icon name="share" size={16} />Share selected</Link>}
            <Button kind="ghost" disabled={busy} onClick={toggleSelection}>Done</Button>
          </div>}
          {selection.length > 0 && <form method="post" onSubmit={bulk} className="space-y-2 border-y border-rule py-3">
            <label className="grid gap-1">Bulk action
              <select name="kind" className="input" value={operation} disabled={busy} onChange={(event) => setOperation(event.currentTarget.value)}>
                <option value="add_tags">Add tags</option>
                {current && <option value="remove_collection">Remove from this collection</option>}
                <option value="delete">Delete bookmarks everywhere</option>
              </select>
            </label>
            {operation === "add_tags" && <label className="grid gap-1">Tags, separated by commas
              <input name="tags" className="input" required maxLength={1000} disabled={busy} />
            </label>}
            {operation === "remove_collection" && <input type="hidden" name="collectionId" value={current?.id ?? ""} />}
            {operation === "delete" && <label className="flex min-h-touch items-center gap-2">
              <input type="checkbox" required disabled={busy} /> Permanently delete these bookmarks from Library and every collection
            </label>}
            <div className="flex flex-wrap gap-2">
              <button className="button" type="submit" disabled={busy}>Apply</button>
            </div>
          </form>}
          <p role="status" className={busy || message ? "library-notice" : "sr-only"}>{busy ? "Working…" : message}</p>
          {visibleBookmarks.length ? (
            <ul className="library-bookmarks" data-view={layout} role="list">
              {visibleBookmarks.map((bookmark) => (
                <li key={bookmark.id} className={`library-bookmark ${selected.includes(bookmark.id) ? "bookmark-selected" : ""}`}>
                    {selecting && <label className="flex min-h-touch min-w-touch items-center justify-center">
                      <span className="sr-only">Select {bookmark.title ?? bookmark.host}</span>
                      <input type="checkbox" className="size-4" checked={selected.includes(bookmark.id)} disabled={busy}
                        onChange={(event) => setSelected(event.currentTarget.checked
                          ? [...selected, bookmark.id] : selected.filter((id) => id !== bookmark.id))} />
                    </label>}
                    <BookmarkIdentity host={bookmark.host} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <a className="record-title-link wrap-anywhere text-row font-semibold" href={bookmark.originalUrl}
                        target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{bookmark.title ?? bookmark.host}<Icon name="external" size={14} className="external-link-icon" /></a>
                      <p className="flex flex-wrap gap-x-2 wrap-anywhere font-mono text-evidence text-ink-muted">
                        <span className="min-w-0 wrap-anywhere"><EvidenceHost host={bookmark.host} /></span>
                        <time dateTime={bookmark.savedAt}>{bookmark.savedAt.slice(0, 10)}</time>
                      </p>
                      {(bookmark.tags.length > 0 || bookmark.collectionIds.length > 0) && <ul className="bookmark-labels" aria-label="Tags and collections">
                        {bookmark.tags.slice(0, 4).map((tag) => <li className="category-tag" key={tag}>#{tag}</li>)}
                        {bookmark.collectionIds.slice(0, 3).map((id) => {
                          const name = collectionNames.get(id);
                          return name && <li key={id}><Link href={`/library/collections/${id}`} prefetch={false} className="bookmark-collection-link category-tag">
                            <Icon name="folder" size={13} />{name}
                          </Link></li>;
                        })}
                      </ul>}
                      {layout !== "compact" && bookmark.note && <p className="bookmark-note text-meta text-ink-muted">{bookmark.note}</p>}
                    </div>
                    <div className="library-bookmark-commands">
                      {collections.length > Number(Boolean(current)) && <LibraryDragHandle
                        source={bookmarkSource(selection.some(({ id }) => id === bookmark.id) ? selection : [bookmark])} />}
                      <BookmarkEditor bookmark={bookmark} collections={collections} collectionNames={collectionNames} onChanged={changed}
                        activeCollection={current?.id} onNotice={setMessage}
                        onOrganize={collections.length > Number(Boolean(current)) ? (mode, opener) => openBookmarkMove([bookmark], opener, mode) : undefined} />
                    </div>
                </li>
              ))}
            </ul>
          ) : <EmptyState message={dated ? "No bookmarks on this page match the date filter." : search ? "No bookmarks match this search." : cursor
            ? "There are no older bookmarks on this page."
            : current ? "No bookmarks are assigned directly to this folder."
            : "Your inbox is empty. Save a bookmark to get started."} />}
          {search ? (
            <nav className="flex flex-wrap gap-3" aria-label="Search pages">
              {search.cursor && <button className="button" type="button" disabled={busy} onClick={() => runSearch(search.filters)}>Newest results</button>}
              {page.nextCursor && <button className="button" type="button" disabled={busy}
                onClick={() => runSearch(search.filters, page.nextCursor ?? "")}>Older results</button>}
            </nav>
          ) : (cursor || page.nextCursor) && (
            <nav className="flex flex-wrap gap-3" aria-label="Bookmark pages">
              {cursor && <Link className="button" href={path} prefetch={false}>Newest bookmarks</Link>}
              {page.nextCursor && <Link className="button" prefetch={false} href={{ pathname: path, query: { cursor: page.nextCursor } }}>Older bookmarks</Link>}
            </nav>
          )}
          {!current && watches?.length ? <Disclosure label="Watched resources">
            <ul className="space-y-1">{watches.map(({ slug, title }, index) => <li key={slug ?? index}>
              {slug && title ? <Link prefetch={false} href={`/resources/${slug}`} className="text-link underline">{title}</Link> : "Unavailable resource"}
            </li>)}</ul>
            <Link href="/account/watchlist" className="text-link underline" prefetch={false}>Open watchlist</Link>
          </Disclosure> : null}
          <DocHelp topic="library.collections-tags" label="Library help">
            <Link href="/docs/library#search" className="text-link underline">Search and filters</Link>
            <Link href="/docs/library#privacy" className="text-link underline">Library privacy</Link>
          </DocHelp>
        </section>
      </div>
      {editor && <CollectionEditor mode={editor.mode} folder={editor.folder} collections={collections} onClose={closeCommand} onDone={collectionEdited} />}
      {moveSource && <MoveDialog tree={tree} source={moveSource} excludeCollectionId={current?.id}
        busy={organizing} onApply={applyOrganization} onClose={closeCommand} />}
    </LibraryDrag>
  );
}
