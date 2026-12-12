"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useContext, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/ui/button";
import { FolderPreview } from "../../../components/ui/folder-preview";
import { ThemeAppearanceContext } from "../../../components/theme-toggle";
import { Icon } from "../../../components/ui/icon";
import { flapHeight, flapWidth, folderTabHeight } from "../../../../vendor/react-bits/folder-geometry";
import { collectionHref, folderSource, type CollectionHierarchy, type DragSource } from "../../../modules/library/hierarchy";
import type { CollectionDto } from "../../../modules/library/types";
import { CollectionMenu, type CollectionCommandHandler } from "./collection-panel";
import { FolderDropZones, LibraryDragHandle, LibraryDropZone, useLibraryDrag } from "./library-drag";

const Folder = dynamic(() => import("../../../../vendor/react-bits/folder"), { ssr: false });
const desktopFolder = "(min-width: 64rem) and (pointer: fine) and (hover: hover) and (forced-colors: none)";
function subscribeFolder(callback: () => void) {
  const media = window.matchMedia(desktopFolder);
  media.addEventListener("change",callback);
  return () => media.removeEventListener("change",callback);
}

const tones = ["blue", "violet", "green", "amber"] as const;
const shelfSize = 12;
const folderScale = 0.57;
const artworkSize = {
  "--library-folder-width": `${flapWidth * folderScale}px`,
  "--library-folder-height": `${(flapHeight + folderTabHeight) * folderScale}px`,
} as CSSProperties;

function folderTone(id: string) {
  return tones[(Number.parseInt(id.slice(-2), 16) || 0) % tones.length];
}

export function LibraryBreadcrumbs({ trail }: { trail: readonly CollectionDto[] }) {
  return <nav className="library-breadcrumbs" aria-label="Collection path">
    <ol role="list">
      <li><LibraryDropZone target={{ kind: "root" }}>
        <Link href="/library" prefetch={false} aria-current={trail.length ? undefined : "page"}>Library</Link>
      </LibraryDropZone></li>
      {trail.map((folder, index) => <li key={folder.id}>
        <Icon name="chevron" size={12} />
        <LibraryDropZone target={{ kind: "inside", id: folder.id }}>
          {index === trail.length - 1 ? <span aria-current="page" title={folder.title}>{folder.title}</span>
            : <Link prefetch={false} href={collectionHref(folder.id)} title={folder.title}>{folder.title}</Link>}
        </LibraryDropZone>
      </li>)}
    </ol>
  </nav>;
}

export function CollectionOverview({ tree, parentId, onCommand, busy, onBookmark }: {
  tree: CollectionHierarchy; parentId: string | null; onCommand: CollectionCommandHandler; busy: boolean; onBookmark: (id: string) => void;
}) {
  const [position, setPosition] = useState(0);
  const [expanded, setExpanded] = useState<string>();
  const desktop = useSyncExternalStore(subscribeFolder, () => window.matchMedia(desktopFolder).matches, () => false);
  const theme = useContext(ThemeAppearanceContext)?.dark ? "dark" : "light";
  const palette = desktop ? getComputedStyle(document.documentElement) : undefined;
  const { onPaperDrag } = useLibraryDrag();
  const router = useRouter();
  const folders = tree.children(parentId);
  const max = Math.max(0, Math.ceil(folders.length / shelfSize) - 1);
  const page = Math.min(position, max);
  if (!folders.length) return null;
  return <section className="library-folder-section" data-desktop-folders={desktop || undefined}
    style={desktop ? artworkSize : undefined} aria-labelledby="library-collections">
    <h2 id="library-collections" className="text-subhead font-display font-semibold">{parentId ? "Subcollections" : "Collections"}</h2>
    <ul className="library-shelf" role="list">
      {folders.slice(page * shelfSize, (page + 1) * shelfSize).map((folder) => {
        const children = tree.children(folder.id);
        const nested = children.length;
        const href = collectionHref(folder.id);
        const bookmarks = folder.preview ?? [];
        const papers: { source: DragSource; title: string; label: string; id: string }[] = desktop ? [
          ...children.slice(0, 4).map((child) => ({ source: folderSource(child), title: child.title, label: "Subcollection", id: child.id })),
          ...bookmarks.map(({ id, updatedAt, title, host }) => ({ source: { kind: "bookmarks" as const, revisions: [{ id, updatedAt }], from: folder.id, label: title }, title, label: host, id })),
        ].slice(0, 6) : [];
        const open = desktop && expanded === folder.id;
        return <li key={folder.id} className="library-folder" data-tone={folderTone(folder.id)} data-expanded={open || undefined}>
          <FolderDropZones id={folder.id}>
            <div className="library-folder-card">
              {desktop && papers.length > 0 && <div className="library-interactive-folder">
                <Folder key={papers.map(({ source, id }) => `${source.kind}:${id}`).join("|")}
                  label={folder.title} size={folderScale} theme={theme} mode="flap" layout="spread" variant="solid" open={open}
                  color={palette?.getPropertyValue("--nl-accent").trim()}
                  paperColor={palette?.getPropertyValue("--nl-folder-paper").trim()}
                  onOpenChange={(next) => setExpanded((current) => next ? folder.id : current === folder.id ? undefined : current)}
                  onPaperDrag={(event) => onPaperDrag(event, papers[event.index]?.source)}
                  renderFocusedAction={(index) => {
                    const item = papers[index];
                    if (!item) return;
                    return <button type="button" className="library-paper-open" disabled={busy} aria-label={`Open ${item.title}`} onClick={(event) => {
                      event.currentTarget.closest("[data-folder-item]")?.querySelector<HTMLElement>("[data-folder-item-trigger]")?.focus();
                      setExpanded(undefined);
                      if (item.source.kind === "folder") router.push(collectionHref(item.id));
                      else onBookmark(item.id);
                    }}>Open</button>;
                  }}>
                  {papers.map(({ id, source, title, label }) => <div key={`${source.kind}:${id}`} className="library-paper-content" title={title}>
                    <Icon name={source.kind === "folder" ? "folder" : "bookmark"} size={13} />
                    <span className="library-paper-title">{title}</span><small>{label}</small>
                  </div>)}
                </Folder>
              </div>}
              <Link href={href} prefetch={false} className="library-folder-link">
                  {!desktop || !papers.length ? <span className="library-folder-art"><FolderPreview titles={[]} />
                    {nested > 0 && <span className="library-nested-mark" aria-hidden="true"><Icon name="layers" size={14} /></span>}
                  </span> : null}
                  <span className="font-medium wrap-anywhere line-clamp-2" title={folder.title}>{folder.title}</span>
                  <span className="text-meta text-ink-muted">{folder.itemCount} {folder.itemCount === 1 ? "bookmark" : "bookmarks"}
                    {nested > 0 && ` · ${nested} ${nested === 1 ? "subfolder" : "subfolders"}`}
                  </span>
              </Link>
              <div className="library-tile-actions">
                <LibraryDragHandle source={folderSource(folder)} />
                <CollectionMenu folder={folder} onCommand={onCommand} busy={busy} />
              </div>
            </div>
          </FolderDropZones>
        </li>;
      })}
    </ul>
    {max > 0 && <nav className="flex flex-wrap items-center gap-2" aria-label="Collection pages">
      <Button kind="ghost" disabled={page === 0} onClick={() => setPosition(page - 1)}>Previous folders</Button>
      <span className="text-meta text-ink-muted" role="status">{page + 1} of {max + 1}</span>
      <Button kind="ghost" disabled={page === max} onClick={() => setPosition(page + 1)}>More folders</Button>
    </nav>}
  </section>;
}
