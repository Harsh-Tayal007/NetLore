import { MAX_COLLECTION_DEPTH, type BookmarkRevision, type CollectionDto, type CollectionMove } from "./types";

export function collectionHierarchy(collections: readonly CollectionDto[]) {
  const byId = new Map(collections.map((folder) => [folder.id, folder]));
  const byParent = new Map<string | null, CollectionDto[]>();
  for (const folder of collections) {
    const siblings = byParent.get(folder.parentId);
    if (siblings) siblings.push(folder);
    else byParent.set(folder.parentId, [folder]);
  }

  const depth = new Map<string, number>();
  const height = new Map<string, number>();
  const ordered: CollectionDto[] = [];
  function visit(folder: CollectionDto, level: number) {
    if (depth.has(folder.id) || level > MAX_COLLECTION_DEPTH) return 0;
    depth.set(folder.id, level);
    ordered.push(folder);
    let max = 0;
    for (const child of byParent.get(folder.id) ?? []) max = Math.max(max, visit(child, level + 1));
    height.set(folder.id, max + 1);
    return max + 1;
  }
  for (const root of byParent.get(null) ?? []) visit(root, 1);

  function children(parentId: string | null) { return byParent.get(parentId) ?? []; }
  function trail(id: string | null) {
    const path: CollectionDto[] = [];
    while (id !== null && depth.has(id) && path.length < MAX_COLLECTION_DEPTH) {
      const folder = byId.get(id)!;
      path.push(folder);
      id = folder.parentId;
    }
    return path.reverse();
  }
  return { byId, depth, height, ordered, children, trail };
}

export type CollectionHierarchy = ReturnType<typeof collectionHierarchy>;
export type DropTarget = { kind: "root" } | { kind: "inside" | "before" | "after"; id: string };
export type FolderSource = { kind: "folder"; id: string; fromParentId: string | null; fromPosition: number; label: string };
export type BookmarkSource = { kind: "bookmarks"; revisions: BookmarkRevision[]; from: string | null; label: string };
export type DragSource = FolderSource | BookmarkSource;
export type DropOperation =
  | { kind: "folder"; value: CollectionMove }
  | { kind: "bookmarks"; revisions: BookmarkRevision[]; collectionId: string; sourceCollectionId: string | null };

export function isSourceFolder(source: DragSource, target: DropTarget | null) {
  return target?.kind === "inside" && target.id === (source.kind === "folder" ? source.fromParentId : source.from);
}

export function finishPaperDrop(tree: CollectionHierarchy, source: DragSource, target: DropTarget | null, cancelled: boolean) {
  if (cancelled || isSourceFolder(source, target)) return { kind: "reinsert" } as const;
  if (!target) return { kind: "visual" } as const;
  const result = resolveLibraryDrop(tree, source, target);
  return result.ok ? { kind: "move", operation: result.operation } as const : { kind: "reject", reason: result.reason } as const;
}

export function folderSource(folder: CollectionDto): FolderSource {
  return { kind: "folder", id: folder.id, fromParentId: folder.parentId, fromPosition: folder.position, label: folder.title };
}

export function collectionHref(id: string | null) {
  return id ? `/library/collections/${id}` : "/library";
}

export function dropLabel(tree: CollectionHierarchy, target: DropTarget) {
  if (target.kind === "root") return "At Library root";
  const title = tree.byId.get(target.id)?.title ?? "unavailable folder";
  return `${target.kind === "inside" ? "Inside" : target.kind === "before" ? "Before" : "After"} ${title}`;
}

export function resolveLibraryDrop(tree: CollectionHierarchy, source: DragSource, target: DropTarget):
  { ok: true; operation: DropOperation } | { ok: false; reason: string } {
  const targetFolder = target.kind === "root" ? undefined : tree.byId.get(target.id);
  if (target.kind !== "root" && (!targetFolder || !tree.depth.has(target.id))) return { ok: false, reason: "That folder is unavailable." };
  if (source.kind === "bookmarks") {
    if (target.kind !== "inside") return { ok: false, reason: "Choose a folder for these bookmarks." };
    if (source.from === target.id) return { ok: false, reason: "These bookmarks are already in this folder." };
    if (source.from && !tree.depth.has(source.from)) return { ok: false, reason: "The source folder is unavailable." };
    return { ok: true, operation: { kind: "bookmarks", revisions: source.revisions, collectionId: target.id, sourceCollectionId: source.from } };
  }

  const folder = tree.byId.get(source.id);
  const subtreeHeight = tree.height.get(source.id);
  if (!folder || !subtreeHeight) return { ok: false, reason: "The source folder is unavailable." };
  if (folder.parentId !== source.fromParentId || folder.position !== source.fromPosition) {
    return { ok: false, reason: "This folder changed. Start the move again." };
  }
  if (targetFolder?.id === folder.id) return { ok: false, reason: "Choose a different folder." };
  const anchor = target.kind === "before" || target.kind === "after" ? { id: target.id, side: target.kind } : null;
  const parentId = anchor ? targetFolder!.parentId : targetFolder?.id ?? null;
  if (!anchor && folder.parentId === parentId) return { ok: false, reason: "This folder is already here." };
  if (tree.trail(parentId).some(({ id }) => id === folder.id)) {
    return { ok: false, reason: "A folder cannot go inside one of its descendants." };
  }
  if ((parentId ? tree.depth.get(parentId)! : 0) + subtreeHeight > MAX_COLLECTION_DEPTH) {
    return { ok: false, reason: "Folders can be nested up to eight levels." };
  }
  return { ok: true, operation: { kind: "folder", value: {
    id: folder.id, fromParentId: source.fromParentId, fromPosition: source.fromPosition, parentId, anchor,
  } } };
}
