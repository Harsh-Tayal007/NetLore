import { sql } from "kysely";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { applyBulkChange, deleteBookmark, relocateCollection, removeCollection, searchLibrary, storeBookmark, storeCollection, updateCollectionTitle } from "../src/app/(account)/library/actions";
import { createAppDb, withOwner, type AppDb } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { decodeCursor, parseTags } from "../src/modules/library/input";
import { deleteCollection, listCollections, moveCollection, saveCollection } from "../src/modules/library/organization";
import { collectionHierarchy, folderSource, resolveLibraryDrop } from "../src/modules/library/hierarchy";
import { bulkChangeBookmarks, listBookmarks, saveBookmark } from "../src/modules/library/repository";
import { exportLibrary } from "../src/modules/library/transfer-repository";
import { createAuth } from "../src/modules/platform/auth/auth";
import { normalizePrivateUrl } from "../src/shared/private-url";
import { emptyTestDatabase } from "./support/postgres";

const boundary = vi.hoisted(() => ({ headers: vi.fn(), runtime: vi.fn() }));
vi.mock("next/headers", () => ({ headers: boundary.headers }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../src/modules/platform/auth/runtime", () => ({ getAuthRuntime: boundary.runtime }));

const origin = "http://127.0.0.1:3000";
type User = { id: string; cookie: string };
let ddl: Pool;
let runtime: Pool;
let db: AppDb;
let auth: ReturnType<typeof createAuth>;
let alice: User;
let bob: User;
let pager: User;

function form(fields: Record<string, string>) {
  const result = new FormData();
  for (const [key, value] of Object.entries(fields)) result.set(key, value);
  return result;
}

function request(user?: User, requestOrigin = origin) {
  boundary.headers.mockResolvedValue(new Headers({ Origin: requestOrigin, Cookie: user?.cookie ?? "" }));
}

async function user(label: string) {
  const response = await auth.api.signUpEmail({
    body: { email: `${label}@example.test`, name: label, password: "disposable-private-organization-fixture" },
    asResponse: true,
  });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  if (!cookie) throw new Error("Expected a fixture session.");
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error("Expected an authenticated fixture.");
  return { id: session.user.id, cookie };
}

async function collection(owner: User, title: string, parentId: string | null = null) {
  expect(await saveCollection(db, owner.id, { id: null, title, parentId })).toBe("saved");
  const item = (await listCollections(db, owner.id)).find((entry) => entry.title === title);
  if (!item) throw new Error("Expected an owner-scoped collection.");
  return item.id;
}

async function bookmark(owner: User, label: string, options: { collectionId?: string; note?: string; tags?: string } = {}) {
  const url = normalizePrivateUrl(`https://fixture.example.test/${label}`);
  if (!url) throw new Error("Expected a valid fixture URL.");
  const stored = await saveBookmark(db, owner.id, {
    ...url, title: label, note: options.note ?? null, collectionId: options.collectionId,
    tags: parseTags(options.tags ?? "") ?? [],
  });
  if (stored.outcome !== "saved") throw new Error("Expected a saved fixture.");
  return stored.revision;
}

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
  expect(await migrate(ddl)).toContain("006_library_organization.sql");
  db = createAppDb(runtime);
  auth = createAuth(runtime, { origin, secret: "disposable-organization-test-only-secret", registrationOpen: true });
  boundary.runtime.mockReturnValue({ origin, db, auth });
  [alice, bob, pager] = await Promise.all([user("alice"), user("bob"), user("pager")]);
  await ddl.query("INSERT INTO public.role_assignment(user_id, role) VALUES ($1, 'admin')", [bob.id]);
}, 20_000);

afterAll(async () => {
  await Promise.all([ddl?.end(), runtime?.end()]);
});

test("collection moves enforce cycle and subtree depth, and deleting a leaf keeps its bookmarks", async () => {
  const root = await collection(alice, "Depth 1");
  let parent = root;
  let seventh = root;
  for (let depth = 2; depth <= 8; depth++) {
    parent = await collection(alice, `Depth ${depth}`, parent);
    if (depth === 7) seventh = parent;
  }
  expect(await saveCollection(db, alice.id, { id: null, title: "Depth 9", parentId: parent })).toBe("depth");
  expect(await saveCollection(db, alice.id, { id: root, title: "Depth 1", parentId: parent })).toBe("cycle");
  expect(await saveCollection(db, alice.id, { id: root, title: "Depth 1", parentId: root })).toBe("cycle");
  const branch = await collection(alice, "Branch");
  const leaf = await collection(alice, "Leaf", branch);
  expect(await saveCollection(db, alice.id, { id: branch, title: "Branch", parentId: seventh })).toBe("depth");
  expect(await deleteCollection(db, alice.id, branch)).toBe("has_children");
  const saved = await bookmark(alice, "keep-after-collection", { collectionId: leaf });
  expect((await listCollections(db, alice.id)).find(({ id }) => id === leaf)?.itemCount).toBe(1);
  request(alice);
  expect(await removeCollection(form({ id: leaf }))).toEqual({ ok: true, data: null });
  expect((await listBookmarks(db, alice.id, null)).bookmarks.find(({ id }) => id === saved.id)?.collectionIds).toEqual([]);
});

test("concurrent moves serialize and stale PostgreSQL snapshots cannot create a cycle", async () => {
  const [left, right] = await Promise.all([collection(alice, "Concurrent left"), collection(alice, "Concurrent right")]);
  const results = await Promise.all([
    saveCollection(db, alice.id, { id: left, title: "Concurrent left", parentId: right }),
    saveCollection(db, alice.id, { id: right, title: "Concurrent right", parentId: left }),
  ]);
  expect(results.sort()).toEqual(["cycle", "saved"]);
  const a = await collection(alice, "Snapshot A");
  const b = await collection(alice, "Snapshot B");
  const first = await runtime.connect();
  const second = await runtime.connect();
  try {
    for (const client of [first, second]) {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      await client.query("SELECT set_config('app.user_id', $1, true)", [alice.id]);
      await client.query("SELECT id FROM public.collection WHERE id = $1", [a]);
    }
    await first.query("UPDATE public.collection SET parent_id = $1 WHERE id = $2", [b, a]);
    await first.query("COMMIT");
    await expect(second.query("UPDATE public.collection SET parent_id = $1 WHERE id = $2", [a, b]))
      .rejects.toMatchObject({ code: "40001" });
  } finally {
    await Promise.all([first.query("ROLLBACK"), second.query("ROLLBACK")]);
    first.release();
    second.release();
  }
});

test("server actions search titles, notes and tags while keeping another owner's data invisible", async () => {
  request();
  const collectionForm = form({ id: "", title: "Search collection", parentId: "", owner_id: bob.id });
  expect(await storeCollection(collectionForm)).toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
  request(alice, "https://other.example.test");
  expect(await storeCollection(collectionForm)).toMatchObject({ ok: false, code: "INVALID_ORIGIN" });
  request(alice);
  expect(await storeCollection(collectionForm)).toEqual({ ok: true, data: null });
  const target = (await listCollections(db, alice.id)).find(({ title }) => title === "Search collection");
  if (!target) throw new Error("Expected the saved test collection.");
  const item = await storeBookmark(form({
    url: "https://example.test/private-search", title: "Alice quasar entry", note: "fixture granular signal",
    tags: "Research, RESEARCH", collectionId: target.id,
  }));
  if (!item.ok) throw new Error("Expected the saved bookmark.");
  const query = (text: string, tag = "", collectionId = "") => form({ query: text, tag, collectionId, cursor: "" });
  expect(await searchLibrary(query("quasar"))).toMatchObject({ ok: true, data: { bookmarks: [{ id: item.data.id }] } });
  expect(await searchLibrary(query("granular", " RESEARCH ", target.id))).toMatchObject({ ok: true, data: {
    bookmarks: [{ id: item.data.id, tags: ["Research"], collectionIds: [target.id] }],
  } });
  request(bob);
  expect(await searchLibrary(query("granular"))).toEqual({ ok: true, data: { bookmarks: [], nextCursor: null } });
  expect(await searchLibrary(query("quasar", "research", target.id))).toEqual({ ok: true, data: { bookmarks: [], nextCursor: null } });
  expect((await listCollections(db, bob.id)).some(({ id }) => id === target.id)).toBe(false);
  expect(await storeCollection(form({ id: target.id, title: "Forbidden rename", parentId: "" })))
    .toMatchObject({ ok: false, code: "NOT_FOUND" });
});

test("RLS and composite foreign keys block cross-owner memberships and tag links", async () => {
  const folder = await collection(alice, "Foreign collection");
  const otherFolder = await collection(bob, "Own collection");
  const first = await bookmark(alice, "foreign-bookmark", { collectionId: folder, tags: "OnlyAlice" });
  const other = await bookmark(bob, "own-bookmark");
  const tag = await withOwner(db, alice.id, (tx) => tx.selectFrom("personal_tag").select("id")
    .where("normalized_name", "=", "onlyalice").executeTakeFirstOrThrow());
  for (const table of ["collection", "collection_item", "personal_tag", "bookmark_tag", "collection_tree_guard"]) {
    expect((await runtime.query(`SELECT owner_id FROM public.${table}`)).rowCount).toBe(0);
  }
  await expect(withOwner(db, bob.id, (tx) => tx.insertInto("collection_item").values({
    owner_id: bob.id, bookmark_id: first.id, collection_id: otherFolder, position: 0,
  }).execute())).rejects.toMatchObject({ code: "23503" });
  await expect(withOwner(db, bob.id, (tx) => tx.insertInto("collection_item").values({
    owner_id: bob.id, bookmark_id: other.id, collection_id: folder, position: 0,
  }).execute())).rejects.toMatchObject({ code: "23503" });
  await expect(withOwner(db, bob.id, (tx) => tx.insertInto("bookmark_tag").values({
    owner_id: bob.id, bookmark_id: other.id, tag_id: tag.id,
  }).execute())).rejects.toMatchObject({ code: "23503" });
  expect(await saveCollection(db, bob.id, { id: otherFolder, title: "Wrong parent", parentId: folder })).toBe("missing");
  const count = await withOwner(db, bob.id, (tx) => tx.selectFrom("bookmark_tag").selectAll().execute());
  expect(count).toEqual([]);
});

test("bulk changes are atomic, revision checked, and keep bookmarks when detaching", async () => {
  const folder = await collection(alice, "Bulk folder");
  const first = await bookmark(alice, "bulk-first", { tags: "Unique" });
  const second = await bookmark(alice, "bulk-second");
  const foreign = await bookmark(bob, "bulk-foreign");
  request(alice);
  expect(await applyBulkChange(form({ kind: "delete", revisions: JSON.stringify([first, foreign]) })))
    .toMatchObject({ ok: false, code: "NOT_FOUND" });
  expect((await listBookmarks(db, alice.id, null)).bookmarks.some(({ id }) => id === first.id)).toBe(true);
  expect(await applyBulkChange(form({ kind: "add_collection", collectionId: folder, revisions: JSON.stringify([first, second]) })))
    .toEqual({ ok: true, data: null });
  expect(await bulkChangeBookmarks(db, alice.id, [first, second], { kind: "delete" })).toBe("stale");
  const filter = { query: "", tag: "", collectionId: folder };
  const picked = (await listBookmarks(db, alice.id, null, filter)).bookmarks;
  expect(picked).toHaveLength(2);
  const twenty = parseTags(Array.from({ length: 20 }, (_, index) => `new-${index}`).join(",")) ?? [];
  expect(await bulkChangeBookmarks(db, alice.id, picked, { kind: "add_tags", tags: twenty })).toBe("tag_limit");
  expect((await listBookmarks(db, alice.id, null, filter)).bookmarks).toEqual(picked);
  expect(await bulkChangeBookmarks(db, alice.id, picked, { kind: "add_tags", tags: parseTags("group, GROUP") ?? [] })).toBe("changed");
  const tagged = (await listBookmarks(db, alice.id, null, { ...filter, tag: "group" })).bookmarks;
  expect(tagged).toHaveLength(2);
  expect(await bulkChangeBookmarks(db, alice.id, tagged, { kind: "remove_collection", collectionId: folder })).toBe("changed");
  expect((await listBookmarks(db, alice.id, null, filter)).bookmarks).toEqual([]);
  const unfiled = (await listBookmarks(db, alice.id, null, { ...filter, collectionId: null, tag: "group" })).bookmarks;
  expect(unfiled).toHaveLength(2);
  expect(await bulkChangeBookmarks(db, alice.id, unfiled, { kind: "delete" })).toBe("changed");
  expect((await listBookmarks(db, alice.id, null, { ...filter, collectionId: null, tag: "group" })).bookmarks).toEqual([]);
  const leftovers = await withOwner(db, alice.id, (tx) => tx.selectFrom("private_url").select("id")
    .where("normalized_url", "in", ["https://fixture.example.test/bulk-first", "https://fixture.example.test/bulk-second"]).execute());
  expect(leftovers).toEqual([]);
});

test("private search paginates a 5,000-bookmark corpus without omissions or overlap", async () => {
  await withOwner(db, pager.id, (tx) => sql`
    WITH inserted AS (
      INSERT INTO public.private_url (owner_id, normalized_url, host)
      SELECT ${pager.id}, 'https://scale.example.test/' || number, 'scale.example.test'
      FROM generate_series(1, 5000) AS number
      RETURNING id, normalized_url
    )
    INSERT INTO public.bookmark (owner_id, private_url_id, original_url, title, note, saved_at)
    SELECT ${pager.id}, id, normalized_url, 'Corpus bookmark',
      CASE WHEN substring(normalized_url FROM '[0-9]+$')::int <= 60 THEN 'fixtureclef' ELSE 'filler' END,
      '2026-01-03T02:03:04.005Z'::timestamptz
    FROM inserted
  `.execute(tx));
  expect((await listBookmarks(db, pager.id, null)).bookmarks).toHaveLength(25);
  const filter = { query: "fixtureclef", tag: "", collectionId: null };
  const ids = new Set<string>();
  let cursor: ReturnType<typeof decodeCursor> = null;
  for (let index = 0; index < 3; index++) {
    const page = await listBookmarks(db, pager.id, cursor, filter);
    expect(page.bookmarks).toHaveLength(index === 2 ? 10 : 25);
    for (const { id } of page.bookmarks) ids.add(id);
    cursor = page.nextCursor ? decodeCursor(page.nextCursor) : null;
  }
  expect(cursor).toBeNull();
  expect(ids.size).toBe(60);
  expect((await listBookmarks(db, bob.id, null, filter)).bookmarks).toEqual([]);
}, 15_000);

test("deleting a disposable account cascades through its collection tree, tags, links, and registry", async () => {
  const account = await user("organization-cascade");
  const root = await collection(account, "Cascade root");
  const child = await collection(account, "Cascade child", root);
  await bookmark(account, "cascade", { collectionId: child, tags: "Local" });
  expect((await listCollections(db, account.id)).find(({ id }) => id === child)?.itemCount).toBe(1);
  await ddl.query("DELETE FROM public.auth_user WHERE id = $1", [account.id]);
  await withOwner(db, account.id, async (tx) => {
    for (const table of ["collection", "collection_tree_guard", "collection_item", "personal_tag", "bookmark_tag", "bookmark", "private_url"]) {
      const result = await sql`SELECT 1 FROM ${sql.table(table)} WHERE owner_id = ${account.id}`.execute(tx);
      expect(result.rows).toEqual([]);
    }
  });
});

test("folder actions persist reparenting, root promotion, and sibling order without changing the subtree", async () => {
  const left = await collection(alice, "Drag source");
  const right = await collection(alice, "Drag destination");
  const child = await collection(alice, "Drag child", left);
  const nested = await collection(alice, "Drag grandchild", child);
  const saved = await bookmark(alice, "drag-keep-child", { collectionId: nested });
  const foreign = await collection(bob, "Drag foreign");

  async function source(id: string) {
    const data = await listCollections(db, alice.id);
    const tree = collectionHierarchy(data);
    return { tree, folder: folderSource(tree.byId.get(id)!) };
  }
  const first = await source(child);
  const result = resolveLibraryDrop(first.tree, first.folder, { kind: "inside", id: right });
  if (!result.ok || result.operation.kind !== "folder") throw new Error("Expected a valid folder move.");
  const { value } = result.operation;
  request(alice, "https://wrong-origin.example.test");
  expect(await relocateCollection(value)).toMatchObject({ ok: false, code: "INVALID_ORIGIN" });
  request(bob);
  expect(await relocateCollection(value)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  request(alice);
  expect(await relocateCollection({ ...value, parentId: "forged" })).toMatchObject({ ok: false, code: "INVALID_INPUT" });
  expect(await relocateCollection({ ...value, parentId: foreign })).toMatchObject({ ok: false, code: "NOT_FOUND" });
  expect(await relocateCollection({ ...value, parentId: child })).toMatchObject({ ok: false, code: "INVALID_PARENT" });
  expect(await relocateCollection({ ...value, parentId: nested })).toMatchObject({ ok: false, code: "INVALID_PARENT" });
  expect((await source(child)).folder.fromParentId).toBe(left);
  expect(await relocateCollection(value)).toEqual({ ok: true, data: { changed: true } });
  expect(await relocateCollection(value)).toMatchObject({ ok: false, code: "STALE" });
  expect(await updateCollectionTitle(form({ id: child, title: "Drag child renamed" }))).toEqual({ ok: true, data: null });

  const moved = await source(child);
  expect(moved.folder.fromParentId).toBe(right);
  expect(moved.tree.trail(nested).map(({ id }) => id)).toEqual([right, child, nested]);
  expect((await listBookmarks(db, alice.id, null, { query: "", tag: "", collectionId: nested })).bookmarks.map(({ id }) => id)).toEqual([saved.id]);

  const rootMove = { id: child, fromParentId: right, fromPosition: moved.folder.fromPosition, parentId: null,
    anchor: { id: left, side: "before" as const } };
  expect(await relocateCollection(rootMove)).toEqual({ ok: true, data: { changed: true } });
  const roots = (await source(child)).tree.children(null);
  expect(roots[roots.findIndex(({ id }) => id === left) - 1].id).toBe(child);
  const rootChild = roots.find(({ id }) => id === child)!;
  expect(await relocateCollection({ id: child, fromParentId: null, fromPosition: rootChild.position, parentId: null,
    anchor: { id: right, side: "after" } })).toEqual({ ok: true, data: { changed: true } });
  const reordered = (await source(child)).tree.children(null);
  expect(reordered[reordered.findIndex(({ id }) => id === right) + 1].id).toBe(child);
  const exported = await exportLibrary(db, alice.id, "json");
  const exportedChild = exported.collections.find(({ title }) => title === "Drag child renamed");
  const exportedGrandchild = exported.collections.find(({ title }) => title === "Drag grandchild");
  expect(exportedChild?.parentId).toBeNull();
  expect(exportedGrandchild?.parentId).toBe(exportedChild?.id);
  expect(exported.bookmarks.find(({ title }) => title === "drag-keep-child")?.memberships[0].collectionId).toBe(exportedGrandchild?.id);
});

test("the drag mutation shares the owner lock and two concurrent inverse moves cannot form a cycle", async () => {
  const left = await collection(alice, "Drag race left");
  const right = await collection(alice, "Drag race right");
  const data = await listCollections(db, alice.id);
  const [first, second] = [left, right].map((id) => data.find((folder) => folder.id === id)!);
  const results = await Promise.all([
    moveCollection(db, alice.id, { id: left, fromParentId: null, fromPosition: first.position, parentId: right, anchor: null }),
    moveCollection(db, alice.id, { id: right, fromParentId: null, fromPosition: second.position, parentId: left, anchor: null }),
  ]);
  expect(results.sort()).toEqual(["cycle", "moved"]);
});

test("a bulk bookmark move removes only the named source and a failed move leaves every membership intact", async () => {
  const source = await collection(alice, "Membership source");
  const other = await collection(alice, "Membership other");
  const target = await collection(alice, "Membership target");
  const foreign = await collection(bob, "Membership foreign");
  const a = await bookmark(alice, "drag-membership-a", { collectionId: source });
  const b = await bookmark(alice, "drag-membership-b", { collectionId: source });
  expect(await bulkChangeBookmarks(db, alice.id, [a], { kind: "add_collection", collectionId: other })).toBe("changed");
  const filter = { query: "", tag: "", collectionId: source };
  const revisions = (await listBookmarks(db, alice.id, null, filter)).bookmarks.map(({ id, updatedAt }) => ({ id, updatedAt }));
  request(alice);
  const move = (from: string, to: string) => applyBulkChange(form({
    kind: "move_collection", collectionId: to, sourceCollectionId: from, revisions: JSON.stringify(revisions),
  }));
  expect(await move(source, foreign)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  expect(await move(other, target)).toMatchObject({ ok: false, code: "STALE" });
  expect((await listBookmarks(db, alice.id, null, filter)).bookmarks.map(({ id }) => id).sort()).toEqual([a.id, b.id].sort());
  expect(await move(source, target)).toEqual({ ok: true, data: null });
  expect(await move(source, target)).toMatchObject({ ok: false, code: "STALE" });
  const moved = (await listBookmarks(db, alice.id, null, { ...filter, collectionId: target })).bookmarks;
  expect(moved.find(({ id }) => id === a.id)?.collectionIds.sort()).toEqual([other, target].sort());
  expect(moved.find(({ id }) => id === b.id)?.collectionIds).toEqual([target]);
  expect((await listBookmarks(db, alice.id, null, filter)).bookmarks).toEqual([]);
});

test("collection removal preserves every other membership and bookmark field until explicit global deletion", async () => {
  const a = await collection(alice, "Detach A");
  const b = await collection(alice, "Detach B");
  const c = await collection(alice, "Detach C");
  const foreign = await collection(bob, "Detach foreign");
  const saved = await bookmark(alice, "detach-collection-regression", { collectionId: a, note: "Keep my note", tags: "Keep" });
  const other = await bookmark(alice, "detach-collection-control", { collectionId: a });
  const read = async () => (await listBookmarks(db, alice.id, null, { query: "detach", tag: "", collectionId: null })).bookmarks.find(({ id }) => id === saved.id)!;
  request(alice);
  const change = (kind: "add_collection" | "remove_collection" | "move_collection", collectionId: string,
    revisions: { id: string; updatedAt: string }[], sourceCollectionId = "") => applyBulkChange(form({
      kind, collectionId, sourceCollectionId, revisions: JSON.stringify(revisions.map(({ id, updatedAt }) => ({ id, updatedAt }))),
    }));
  expect(await change("add_collection", b, [await read()])).toMatchObject({ ok: true });
  expect(await change("add_collection", c, [await read()])).toMatchObject({ ok: true });
  const original = await read();
  expect(original.collectionIds.sort()).toEqual([a, b, c].sort());

  expect(await change("remove_collection", foreign, [original])).toMatchObject({ ok: false, code: "NOT_FOUND" });
  request(bob);
  expect(await change("remove_collection", a, [original])).toMatchObject({ ok: false, code: "NOT_FOUND" });
  request(alice);
  expect(await change("remove_collection", b, [original, other])).toMatchObject({ ok: false, code: "STALE" });
  expect((await read()).collectionIds.sort()).toEqual([a, b, c].sort());

  expect(await change("remove_collection", a, [original, other])).toMatchObject({ ok: true });
  expect((await read()).collectionIds.sort()).toEqual([b, c].sort());
  expect(await change("remove_collection", b, [await read()])).toMatchObject({ ok: true });
  expect((await read()).collectionIds).toEqual([c]);
  expect(await change("remove_collection", c, [await read()])).toMatchObject({ ok: true });
  expect(await read()).toMatchObject({ id: original.id, collectionIds: [], note: original.note, tags: original.tags, savedAt: original.savedAt });

  expect(await change("add_collection", a, [await read()])).toMatchObject({ ok: true });
  expect(await change("add_collection", c, [await read()])).toMatchObject({ ok: true });
  expect(await change("move_collection", b, [await read()], a)).toMatchObject({ ok: true });
  const current = await read();
  expect(current.collectionIds.sort()).toEqual([b, c].sort());
  expect(await deleteBookmark(form({ id: current.id, updatedAt: current.updatedAt }))).toMatchObject({ ok: true });
  expect(await read()).toBeUndefined();
  expect((await listCollections(db, alice.id)).filter(({ id }) => [a, b, c].includes(id)).every(({ itemCount }) => itemCount === 0)).toBe(true);
});
