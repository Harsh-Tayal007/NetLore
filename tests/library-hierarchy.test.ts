import { describe, expect, test } from "vitest";
import { collectionHierarchy, finishPaperDrop, folderSource, resolveLibraryDrop, type BookmarkSource } from "../src/modules/library/hierarchy";
import type { CollectionDto } from "../src/modules/library/types";

const folder = (id: string, parentId: string | null, position = 0): CollectionDto => ({
  id, parentId, position, itemCount: 0, title: id,
});
const root = folder("root", null);
const branch = folder("branch", null, 1);
const child = folder("child", root.id);
const leaf = folder("leaf", child.id);
const other = folder("other", branch.id);
const tree = collectionHierarchy([root, child, leaf, branch, other]);

describe("library hierarchy", () => {
  test("shows roots or immediate children in saved sibling order and constructs the full breadcrumb", () => {
    expect(tree.children(null).map(({ id }) => id)).toEqual(["root", "branch"]);
    expect(tree.children(root.id).map(({ id }) => id)).toEqual(["child"]);
    expect(tree.children(child.id)).toEqual([leaf]);
    expect(tree.children(leaf.id)).toEqual([]);
    expect(tree.trail(leaf.id).map(({ id }) => id)).toEqual(["root", "child", "leaf"]);
    expect(tree.trail("unavailable")).toEqual([]);
  });

  test("resolves explicit root, inside, before, and after destinations independently", () => {
    const source = folderSource(child);
    expect(resolveLibraryDrop(tree, source, { kind: "root" })).toMatchObject({
      ok: true, operation: { kind: "folder", value: { id: child.id, fromParentId: root.id, parentId: null, anchor: null } },
    });
    expect(resolveLibraryDrop(tree, source, { kind: "inside", id: branch.id })).toMatchObject({
      ok: true, operation: { value: { parentId: branch.id, anchor: null } },
    });
    for (const side of ["before", "after"] as const) {
      expect(resolveLibraryDrop(tree, source, { kind: side, id: other.id })).toMatchObject({
        ok: true, operation: { value: { parentId: branch.id, anchor: { side, id: other.id } } },
      });
    }
  });

  test("rejects unavailable, stale, cyclic, redundant, and too-deep drops without changing hierarchy", () => {
    const original = tree.children(null).slice();
    for (const id of [root.id, child.id, leaf.id, "deleted"]) {
      expect(resolveLibraryDrop(tree, folderSource(root), { kind: "inside", id })).toMatchObject({ ok: false });
    }
    expect(resolveLibraryDrop(tree, { ...folderSource(root), fromPosition: 99 }, { kind: "inside", id: branch.id })).toMatchObject({ ok: false });
    expect(resolveLibraryDrop(tree, folderSource(root), { kind: "root" })).toMatchObject({ ok: false });
    expect(tree.children(null)).toEqual(original);
    const deep = Array.from({ length: 8 }, (_, index) => folder(`deep${index}`, index === 0 ? null : `deep${index - 1}`));
    const nested = collectionHierarchy([...deep, root, child]);
    expect(nested.trail("deep7")).toHaveLength(8);
    expect(resolveLibraryDrop(nested, folderSource(root), { kind: "inside", id: "deep6" })).toMatchObject({ ok: false });
  });

  test("transfers only the source membership for selected bookmarks and preserves Inbox behavior", () => {
    const source: BookmarkSource = { kind: "bookmarks", from: root.id, label: "2 bookmarks",
      revisions: [{ id: "b1", updatedAt: "t1" }, { id: "b2", updatedAt: "t2" }] };
    const destination = { kind: "inside", id: other.id } as const;
    expect(resolveLibraryDrop(tree, source, destination)).toEqual({
      ok: true, operation: { kind: "bookmarks", revisions: source.revisions, collectionId: other.id, sourceCollectionId: root.id },
    });
    expect(resolveLibraryDrop(tree, { ...source, from: null }, destination)).toMatchObject({
      operation: { collectionId: other.id, sourceCollectionId: null },
    });
    expect(resolveLibraryDrop(tree, source, { kind: "root" })).toMatchObject({ ok: false });
    expect(resolveLibraryDrop(tree, source, { kind: "before", id: other.id })).toMatchObject({ ok: false });
    expect(resolveLibraryDrop(tree, source, { kind: "inside", id: root.id })).toMatchObject({ ok: false });
  });

  test("native papers stay visual off-target and only commit eligible deliberate drops", () => {
    const source: BookmarkSource = { kind: "bookmarks", from: root.id, label: "Bookmark", revisions: [{ id: "b1", updatedAt: "t1" }] };
    const target = { kind: "inside", id: branch.id } as const;
    expect(finishPaperDrop(tree, source, null, false)).toEqual({ kind: "visual" });
    expect(finishPaperDrop(tree, source, target, true)).toEqual({ kind: "reinsert" });
    expect(finishPaperDrop(tree, source, { kind: "inside", id: root.id }, false)).toEqual({ kind: "reinsert" });
    expect(finishPaperDrop(tree, source, { kind: "inside", id: "missing" }, false)).toMatchObject({ kind: "reject" });
    expect(finishPaperDrop(tree, source, target, false)).toEqual({
      kind: "move", operation: { kind: "bookmarks", revisions: source.revisions, collectionId: branch.id, sourceCollectionId: root.id },
    });
    expect(finishPaperDrop(tree, folderSource(child), { kind: "inside", id: leaf.id }, false)).toMatchObject({ kind: "reject" });
  });
});
