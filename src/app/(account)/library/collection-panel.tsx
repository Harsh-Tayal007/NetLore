"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { useId, useRef, type KeyboardEvent } from "react";
import { IconButton } from "../../../components/ui/button";
import { Icon } from "../../../components/ui/icon";
import { collectionHref, folderSource, type CollectionHierarchy } from "../../../modules/library/hierarchy";
import type { CollectionDto } from "../../../modules/library/types";
import { FolderDropZones, LibraryDragHandle, LibraryDropZone } from "./library-drag";

export type CollectionCommand = "new" | "rename" | "move" | "delete";
export type CollectionCommandHandler = (command: CollectionCommand, folder: CollectionDto | null, opener: HTMLElement | null) => void;

export function CollectionMenu({ folder, onCommand, busy, className }: {
  folder: CollectionDto | null; onCommand: CollectionCommandHandler; busy: boolean; className?: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  function choose(command: CollectionCommand) {
    openingDialog.current = true;
    onCommand(command, folder, trigger.current);
  }
  return <Menu.Root modal={false}>
    <Menu.Trigger asChild><IconButton ref={trigger} disabled={busy} className={className}
      label={folder ? `Actions for collection ${folder.title}` : "Collection actions"} icon="more" /></Menu.Trigger>
    <Menu.Portal><Menu.Content className="site-menu" sideOffset={5} align="end" collisionPadding={12} onCloseAutoFocus={(event) => {
      if (openingDialog.current) event.preventDefault();
      openingDialog.current = false;
    }}>
      <Menu.Item className="site-menu-item" onSelect={() => choose("new")}>{folder ? "New subcollection" : "New collection"}</Menu.Item>
      {folder && <>
        <Menu.Item className="site-menu-item" onSelect={() => choose("rename")}>Rename</Menu.Item>
        <Menu.Item className="site-menu-item" onSelect={() => choose("move")}>Move to…</Menu.Item>
        <Menu.Item asChild><Link className="site-menu-item" href={`/library/shares?collection=${folder.id}`} prefetch={false}>Share collection</Link></Menu.Item>
        <Menu.Separator className="site-menu-separator" />
        <Menu.Item className="site-menu-item library-destructive" onSelect={() => choose("delete")}>Delete collection</Menu.Item>
      </>}
    </Menu.Content></Menu.Portal>
  </Menu.Root>;
}

type TreeProps = {
  tree: CollectionHierarchy; active?: string; expanded: ReadonlySet<string>; busy: boolean;
  onToggle: (id: string, open: boolean) => void; onCommand: CollectionCommandHandler; onNavigate?: () => void;
};

function TreeLinkKeys(event: KeyboardEvent<HTMLAnchorElement>, { folder, next, expanded, onToggle }: {
  folder?: CollectionDto; next?: string; expanded: boolean; onToggle: TreeProps["onToggle"];
}) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const links = [...(event.currentTarget.closest("nav")?.querySelectorAll<HTMLAnchorElement>("[data-folder-link]") ?? [])];
  const index = links.indexOf(event.currentTarget);
  let target: HTMLAnchorElement | undefined;
  if (event.key === "ArrowDown") target = links[index + 1];
  if (event.key === "ArrowUp") target = links[index - 1];
  if (event.key === "Home") target = links[0];
  if (event.key === "End") target = links.at(-1);
  if (event.key === "ArrowRight" && next && folder) {
    if (!expanded) { event.preventDefault(); onToggle(folder.id, true); return; }
    target = links.find((link) => link.dataset.folderLink === next);
  }
  if (event.key === "ArrowLeft" && folder) {
    if (expanded) { event.preventDefault(); onToggle(folder.id, false); return; }
    target = links.find((link) => link.dataset.folderLink === (folder.parentId ?? "root"));
  }
  if (target) { event.preventDefault(); target.focus(); }
}

function CollectionBranch({ folder, ...options }: { folder: CollectionDto } & TreeProps) {
  const { active, busy, expanded, onCommand, onNavigate, onToggle, tree } = options;
  const branchId = useId();
  const children = tree.children(folder.id);
  const open = expanded.has(folder.id) && children.length > 0;
  return <li>
    <FolderDropZones id={folder.id}><div className="collection-tree-row" data-active={folder.id === active || undefined}>
      {children.length > 0 ? <IconButton icon="chevron" className="collection-expand" label={`${open ? "Collapse" : "Expand"} ${folder.title}`}
        aria-expanded={open} aria-controls={open ? branchId : undefined} onClick={() => onToggle(folder.id, !open)} />
        : <span className="collection-expand" aria-hidden="true" />}
      <Link className="collection-tree-link" href={collectionHref(folder.id)} prefetch={false} title={folder.title}
        aria-current={folder.id === active ? "page" : undefined} data-folder-link={folder.id} onNavigate={onNavigate}
        onKeyDown={(event) => TreeLinkKeys(event, { folder, next: children[0]?.id, expanded: open, onToggle })}>
        <Icon name="folder" size={14} /><span className="collection-tree-title">{folder.title}</span>
        <span className="collection-tree-count" aria-hidden="true">{folder.itemCount}</span>
        <span className="sr-only">, {folder.itemCount} {folder.itemCount === 1 ? "bookmark" : "bookmarks"}</span>
      </Link>
      <div className="collection-tree-actions">
        <LibraryDragHandle source={folderSource(folder)} />
        <CollectionMenu folder={folder} onCommand={onCommand} busy={busy} />
      </div>
    </div></FolderDropZones>
    {open && <ul className="collection-tree-branch" id={branchId} role="list">
      {children.map((child) => <CollectionBranch key={child.id} folder={child} {...options} />)}
    </ul>}
  </li>;
}

export function CollectionPanel(options: TreeProps) {
  return <nav aria-label="Collection tree" className="collection-tree">
    <LibraryDropZone target={{ kind: "root" }}>
      <Link href="/library" prefetch={false} aria-current={!options.active ? "page" : undefined}
        data-folder-link="root" className="collection-tree-link collection-tree-root" onNavigate={options.onNavigate}
        onKeyDown={(event) => TreeLinkKeys(event, { expanded: false, onToggle: options.onToggle })}>
        <Icon name="library" size={16} />Inbox
      </Link>
    </LibraryDropZone>
    <ul role="list">
      {options.tree.children(null).map((folder) => <CollectionBranch key={folder.id} folder={folder} {...options} />)}
    </ul>
  </nav>;
}
