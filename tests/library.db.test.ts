import { randomBytes } from "node:crypto";
import { sql } from "kysely";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { deleteBookmark, reviewBookmark, storeBookmark } from "../src/app/(account)/library/actions";
import { createAppDb, withOwner, type AppDb } from "../src/db/database";
import { POST as extensionPost, OPTIONS as extensionOptions } from "../src/app/api/extension/route";
import { migrate } from "../src/db/migrations";
import { decodeCursor } from "../src/modules/library/input";
import { countBookmarks, editBookmark, findDuplicate, listBookmarks, readBookmark, removeBookmark, saveBookmark } from "../src/modules/library/repository";
import { listCollections, saveCollection } from "../src/modules/library/organization";
import { extensionHash } from "../src/modules/extension/access";
import { searchPersonal } from "../src/modules/search/personal";
import type { BookmarkRevision } from "../src/modules/library/types";
import { createAuth } from "../src/modules/platform/auth/auth";
import { normalizePrivateUrl } from "../src/shared/private-url";
import { campaignLink } from "../src/modules/tools/local-links";
import { emptyTestDatabase } from "./support/postgres";

const boundary = vi.hoisted(() => ({ headers: vi.fn(), settings: vi.fn(), refresh: vi.fn() }));
vi.mock("next/headers", () => ({ headers: boundary.headers }));
vi.mock("next/cache", () => ({ revalidatePath: boundary.refresh }));
vi.mock("../src/modules/platform/auth/runtime", () => ({ getAuthRuntime: boundary.settings }));

const origin = "http://127.0.0.1:3000";
type User = { id: string; cookie: string };
let ddl: Pool;
let runtime: Pool;
let db: AppDb;
let auth: ReturnType<typeof createAuth>;
let alice: User;
let bob: User;
let pager: User;

async function user(email: string): Promise<User> {
  const response = await auth.api.signUpEmail({
    body: { email, name: "Library fixture", password: "disposable-library-fixture-password" }, asResponse: true,
  });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  if (!cookie) throw new Error("Could not create a fixture session.");
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error("Expected an authenticated fixture.");
  return { id: session.user.id, cookie };
}

function request(user?: User, requestOrigin = origin) {
  boundary.headers.mockResolvedValue(new Headers({ Origin: requestOrigin, Cookie: user?.cookie ?? "" }));
}

function toForm(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

function draft(url: string, note: string | null = null) {
  const parsed = normalizePrivateUrl(url);
  if (!parsed) throw new Error("Invalid fixture link.");
  return { ...parsed, title: null, note };
}

async function saved(owner: User, value: ReturnType<typeof draft>) {
  const result = await saveBookmark(db, owner.id, value);
  if (result.outcome !== "saved") throw new Error("Expected a newly saved fixture.");
  return result.revision;
}

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
  expect(await migrate(ddl)).toContain("005_private_library.sql");
  db = createAppDb(runtime);
  auth = createAuth(runtime, { origin, secret: "library-integration-test-only-secret", registrationOpen: true });
  boundary.settings.mockReturnValue({ db, auth, origin, pool:runtime });
  [alice, bob, pager] = await Promise.all([
    user("alice@example.test"), user("bob@example.test"), user("pager@example.test"),
  ]);
  await ddl.query("INSERT INTO public.role_assignment (user_id, role) VALUES ($1, 'admin')", [bob.id]);
}, 20_000);

afterAll(async () => {
  await Promise.all([ddl?.end(), runtime?.end()]);
});

test("actions use the validated session and exact origin and hide another owner's bookmark", async () => {
  const url = "https://x.com/example/status/123?utm_source=fixture#Read";
  const form = toForm({ url, title: "Example link", note: "Only Alice", owner_id: bob.id });
  request();
  expect(await storeBookmark(form)).toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
  request(alice, "https://other.example.test");
  expect(await storeBookmark(form)).toMatchObject({ ok: false, code: "INVALID_ORIGIN" });
  request(alice);
  const preview = await reviewBookmark(form);
  expect(preview).toEqual({ ok: true, data: { normalizedUrl: "https://x.com/example/status/123#Read", duplicate: false } });
  const stored = await storeBookmark(form);
  expect(stored.ok).toBe(true);
  if (!stored.ok) throw new Error("Expected a saved bookmark.");
  expect(await listBookmarks(db, bob.id, null)).toEqual({ bookmarks: [], nextCursor: null });
  expect(await countBookmarks(db, bob.id)).toBe(0);
  expect(await countBookmarks(db, alice.id)).toBe(1);
  expect((await listBookmarks(db, alice.id, null)).bookmarks[0]).toMatchObject({ originalUrl: url, note: "Only Alice" });
  expect(await reviewBookmark(form)).toMatchObject({ ok: true, data: { duplicate: true } });
  const { id, updatedAt } = stored.data;
  request(bob);
  expect(await reviewBookmark(form)).toMatchObject({ ok: true, data: { duplicate: false } });
  const attempted = toForm({ url, id, updatedAt, title: "Changed", note: "Changed" });
  expect(await storeBookmark(attempted)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  expect(await deleteBookmark(attempted)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  expect((await listBookmarks(db, alice.id, null)).bookmarks[0].note).toBe("Only Alice");
});

test("RLS denies missing and foreign context even for staff and the composite FK rejects foreign links", async () => {
  const row = await saved(alice, draft("https://private.example.test/fk"));
  const url = await withOwner(db, alice.id, (tx) => tx.selectFrom("bookmark").select("private_url_id")
    .where("id", "=", row.id).executeTakeFirstOrThrow());
  const client = await runtime.connect();
  try {
    expect((await client.query("SELECT id FROM private_url")).rowCount).toBe(0);
    expect((await client.query("SELECT id FROM bookmark")).rowCount).toBe(0);
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [bob.id]);
    expect((await client.query("SELECT id FROM bookmark WHERE id = $1", [row.id])).rowCount).toBe(0);
    expect((await client.query("SELECT id FROM private_url WHERE id = $1", [url.private_url_id])).rowCount).toBe(0);
    expect((await client.query("UPDATE bookmark SET note = 'forbidden' WHERE id = $1", [row.id])).rowCount).toBe(0);
    expect((await client.query("DELETE FROM bookmark WHERE id = $1", [row.id])).rowCount).toBe(0);
    await client.query("COMMIT");
    expect((await client.query("SELECT id FROM bookmark")).rowCount).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
  await expect(runtime.query("INSERT INTO bookmark(owner_id, private_url_id, original_url) VALUES ($1,$2,$3)",
    [alice.id, url.private_url_id, "https://private.example.test/fk"])).rejects.toMatchObject({ code: "42501" });
  await expect(withOwner(db, bob.id, (tx) => sql`
    INSERT INTO bookmark(owner_id, private_url_id, original_url)
    VALUES (${bob.id},${url.private_url_id}::uuid,'https://private.example.test/fk')
  `.execute(tx))).rejects.toMatchObject({ code: "23503" });
  await expect(withOwner(db, bob.id, (tx) => sql`
    INSERT INTO private_url(owner_id, normalized_url, host)
    VALUES (${alice.id},'https://private.example.test/foreign','private.example.test')
  `.execute(tx))).rejects.toMatchObject({ code: "42501" });
});

test("concurrent saves dedupe per owner, preserve notes, and accept long, high-entropy URLs", async () => {
  const first = draft("https://example.test/Dedupe?utm_medium=feed#a", "First attempted note");
  const second = draft("https://example.test/Dedupe#a", "Second attempted note");
  const results = await Promise.all([saveBookmark(db, alice.id, first), saveBookmark(db, alice.id, second)]);
  expect(results.map((result) => result.outcome).sort()).toEqual(["duplicate", "saved"]);
  const winning = results[0].outcome === "saved" ? first : second;
  const match = (await listBookmarks(db, alice.id, null)).bookmarks.filter((bookmark) => bookmark.normalizedUrl === first.normalizedUrl);
  expect(match).toHaveLength(1);
  expect(match[0]).toMatchObject({ originalUrl: winning.originalUrl, note: winning.note });
  expect(await findDuplicate(db, bob.id, first.normalizedUrl)).toBe(false);
  await saved(bob, { ...second, note: "Bob's own note" });
  expect(await findDuplicate(db, bob.id, second.normalizedUrl)).toBe(true);
  const long = draft(`https://example.test/long?k=${randomBytes(2800).toString("base64url")}`);
  await saved(alice, long);
  expect(await findDuplicate(db, alice.id, long.normalizedUrl)).toBe(true);
  const unicode = draft("https://example.test/Café#Étage");
  await saved(alice, unicode);
  expect(await findDuplicate(db, alice.id, unicode.normalizedUrl)).toBe(true);
});

test("editing and deleting honor revisions and clean up replaced or unused URL rows", async () => {
  const original = draft("https://example.test/before", "Original note");
  const revision = await saved(alice, original);
  const other = draft("https://example.test/conflict");
  await saved(alice, other);
  expect(await editBookmark(db, alice.id, revision, other)).toEqual({ outcome: "duplicate" });
  expect(await findDuplicate(db, alice.id, original.normalizedUrl)).toBe(true);
  const changed = draft("https://example.test/After#Kept", "Changed note");
  request(alice);
  const edited = await storeBookmark(toForm({ ...revision, url: changed.originalUrl, title: "Changed title", note: "Changed note" }));
  expect(edited.ok).toBe(true);
  if (!edited.ok) throw new Error("Expected an updated revision.");
  const next: BookmarkRevision = edited.data;
  expect(next.updatedAt).not.toBe(revision.updatedAt);
  expect(await removeBookmark(db, alice.id, revision)).toBe("stale");
  expect(await editBookmark(db, alice.id, revision, original)).toEqual({ outcome: "stale" });
  expect((await listBookmarks(db, alice.id, null)).bookmarks.find(({ id }) => id === revision.id))
    .toMatchObject({ originalUrl: changed.originalUrl, note: "Changed note", title: "Changed title" });
  const remaining = () => withOwner(db, alice.id, (tx) => tx.selectFrom("private_url").select("normalized_url")
    .where("normalized_url", "in", [original.normalizedUrl, changed.normalizedUrl]).execute());
  expect(await remaining()).toEqual([{ normalized_url: changed.normalizedUrl }]);
  expect(await deleteBookmark(toForm(next))).toMatchObject({ ok: true });
  expect(await remaining()).toEqual([]);
});

test("pagination is stable across identical save times and newer inserts", async () => {
  const date = new Date("2026-01-03T02:03:04.005Z");
  await withOwner(db, pager.id, async (tx) => {
    const urls = Array.from({ length: 27 }, (_, index) => `https://pager.example.test/${index}`);
    const registry = await tx.insertInto("private_url").values(urls.map((url) => ({
      owner_id: pager.id, normalized_url: url, host: "pager.example.test",
    }))).returning(["id", "normalized_url"]).execute();
    await tx.insertInto("bookmark").values(registry.map((entry) => ({
      owner_id: pager.id, private_url_id: entry.id, original_url: entry.normalized_url,
      title: null, note: null, saved_at: date,
    }))).execute();
  });
  const first = await listBookmarks(db, pager.id, null);
  expect(first.bookmarks).toHaveLength(25);
  const cursor = first.nextCursor && decodeCursor(first.nextCursor);
  if (!cursor) throw new Error("Expected another page.");
  expect(cursor.savedAt).toBe(date.toISOString());
  const latest = await saved(pager, draft("https://pager.example.test/new"));
  const next = await listBookmarks(db, pager.id, cursor);
  expect(next.bookmarks).toHaveLength(2);
  expect(next.nextCursor).toBeNull();
  const ids = [...first.bookmarks, ...next.bookmarks].map((bookmark) => bookmark.id);
  expect(new Set(ids).size).toBe(27);
  expect(ids).not.toContain(latest.id);
  expect((await listBookmarks(db, pager.id, null)).bookmarks[0].id).toBe(latest.id);
  await ddl.query("DELETE FROM public.auth_user WHERE id = $1", [pager.id]);
  const remaining = await withOwner(db, pager.id, async (tx) => [
    (await tx.selectFrom("private_url").select("id").execute()).length,
    (await tx.selectFrom("bookmark").select("id").execute()).length,
  ]);
  expect(remaining).toEqual([0, 0]);
});

test("extension grants are expiring, scope-limited and bound to the owning Library", async () => {
  const extension = "chrome-extension://"+"a".repeat(32);
  vi.stubEnv("NETLORE_EXTENSION_ORIGIN",extension);
  const session = async (member: User) => (await auth.api.getSession({ headers:new Headers({ cookie:member.cookie }) }))!.session.id;
  const aliceSession = await session(alice);
  const bobSession = await session(bob);
  const send = (body: object, token?: string, requestOrigin = extension) => extensionPost(new Request(origin+"/api/extension",{
    method:"POST",headers:{ origin:requestOrigin,"content-type":"application/json",...(token ? { authorization:"Bearer "+token } : {}) },
    body:JSON.stringify(body),
  }));
  const pairing = async () => {
    const verifier = randomBytes(32).toString("base64url");
    expect((await runtime.query("SELECT public.extension_approve($1,$2) AS status",[aliceSession,extensionHash(verifier)])).rows[0].status).toBe("ok");
    const response = await send({ operation:"exchange",verifier });
    expect(response.status).toBe(200);
    const { token } = await response.json();
    expect((await send({ operation:"exchange",verifier })).status).toBe(409);
    return token as string;
  };
  try {
    expect(extensionOptions(new Request(origin+"/api/extension",{ headers:{ origin:extension } })).status).toBe(204);
    expect((await send({ operation:"collections" },undefined,"https://other.example")).status).toBe(403);
    expect((await send({ operation:"collections" })).status).toBe(401);
    expect((await send({ operation:"admin" })).status).toBe(400);
    const token = await pairing();
    await saveCollection(db,alice.id,{ id:null,parentId:null,title:"Extension fixtures" });
    await saveCollection(db,bob.id,{ id:null,parentId:null,title:"Foreign extension folder" });
    const own = (await listCollections(db,alice.id)).find((item) => item.title==="Extension fixtures")!;
    const foreign = (await listCollections(db,bob.id)).find((item) => item.title==="Foreign extension folder")!;
    const list = await send({ operation:"collections" },token);
    expect(list.headers.get("cache-control")).toContain("no-store");
    expect((await list.json()).collections).not.toContainEqual(expect.objectContaining({ id:foreign.id }));
    const bookmark = { operation:"save", url:"https://example.org/extension-save", title:"Extension fixture",
      note:"Only this owner can search an extension note", tags:"Extension fixture" };
    expect((await send({ ...bookmark,collectionId:foreign.id },token)).status).toBe(409);
    const savedResponse = await send({ ...bookmark,collectionId:own.id },token);
    expect(savedResponse.status).toBe(201);
    const { id } = await savedResponse.json();
    expect(await readBookmark(db,bob.id,id)).toBeNull();
    expect((await listCollections(db,alice.id)).find((folder) => folder.id===own.id)?.preview).toMatchObject([{ id,host:"example.org" }]);
    expect(JSON.stringify(await listCollections(db,bob.id))).not.toContain(id);
    expect((await searchPersonal(db,alice.id,{ q:"extension note",scope:"library",collection:own.id,circle:"" })).library).toMatchObject([{ id }]);
    expect((await searchPersonal(db,bob.id,{ q:"extension note",scope:"library",collection:"",circle:"" })).library).toEqual([]);
    expect((await send({ ...bookmark,collectionId:"" },token)).status).toBe(409);
    const { rows } = await runtime.query("SELECT public.extension_grants($1) AS data",[aliceSession]);
    const grant = rows[0].data[0].id;
    expect((await runtime.query("SELECT public.extension_revoke($1,$2) AS result",[bobSession,grant])).rows[0].result).toBe(false);
    expect((await runtime.query("SELECT public.extension_revoke($1,$2) AS result",[aliceSession,grant])).rows[0].result).toBe(true);
    expect((await send({ operation:"collections" },token)).status).toBe(401);
    const expired = await pairing();
    await ddl.query("UPDATE netlore_extension.grant SET expires_at=now()-interval '1 minute' WHERE token_hash=$1",[extensionHash(expired)]);
    expect((await send({ operation:"collections" },expired)).status).toBe(401);
  } finally { vi.unstubAllEnvs(); }
});

test("a tool-generated URL saves via the existing owner-scoped bookmark action", async () => {
  const url = campaignLink("https://example.org/tool-private-output",["editorial","email","private campaign","",""]);
  if (!url) throw new Error("The fixture campaign URL could not be generated");
  const form = toForm({ url,title:"",note:"" });
  request();
  expect(await storeBookmark(form)).toMatchObject({ ok:false,code:"UNAUTHENTICATED" });
  request(alice);
  const saved = await storeBookmark(form);
  expect(saved.ok).toBe(true);
  if (!saved.ok) throw new Error("Expected tool output to be saved");
  expect(await readBookmark(db,alice.id,saved.data.id)).toMatchObject({ originalUrl:url,note:null });
  expect(await readBookmark(db,bob.id,saved.data.id)).toBeNull();
  expect(await storeBookmark(form)).toMatchObject({ ok:false,code:"DUPLICATE" });
});
