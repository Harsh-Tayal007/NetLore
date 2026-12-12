import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createAppDb, withOwner } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { blankBookmark, emptyBundle, MAX_FILE_BYTES, type TransferBundle } from "../src/modules/library/transfer-data";
import { parseTransfer } from "../src/modules/library/transfer-formats";
import { handleExport, handleImport } from "../src/modules/library/transfer-requests";
import { createAuth } from "../src/modules/platform/auth/auth";
import { emptyTestDatabase } from "./support/postgres";

const origin = "http://127.0.0.1:3000";
type User = { id: string; cookie: string };
let ddl: Pool;
let settings: NonNullable<Parameters<typeof handleImport>[1]>;
let first: User;
let second: User;
let roundTrip: User;

async function user(email: string): Promise<User> {
  const response = await settings.auth.api.signUpEmail({
    body: { email, name: "Transfer fixture", password: "disposable-transfer-fixture-password" }, asResponse: true,
  });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  if (!cookie) throw new Error("Expected a fixture session cookie.");
  const session = await settings.auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error("Expected an authenticated fixture.");
  return { id: session.user.id, cookie };
}

beforeAll(async () => {
  const pools = await emptyTestDatabase();
  ddl = pools.ddl;
  pools.runtime.options.statement_timeout = 5000;
  const auth = createAuth(pools.runtime, { origin, secret: "transfer-integration-test-only-secret", registrationOpen: true });
  settings = { db: createAppDb(pools.runtime), pool: pools.runtime, auth, origin, registrationOpen: true, recoveryEnabled: false,
    verificationEnabled: false, rateSecret: "transfer-disposable-rate-secret" };
  expect(await migrate(ddl)).toContain("007_library_import.sql");
  [first, second, roundTrip] = await Promise.all([user("first@example.test"), user("second@example.test"), user("round-trip@example.test")]);
}, 20_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await Promise.all([ddl?.end(), settings?.pool.end()]);
});

function upload(source: BodyInit, user?: User, options: Record<string, string> = {}) {
  const headers = {
    origin, cookie: user?.cookie ?? "", "content-type": "application/octet-stream", "x-netlore-format": "json", ...options,
  };
  return handleImport(new Request(`${origin}/library/import/file`, { method: "POST", headers, body: source }), settings);
}

function download(user?: User, format = "json") {
  return handleExport(new Request(`${origin}/library/export?format=${format}`, { headers: { cookie: user?.cookie ?? "" } }), settings);
}

async function preview(source: string, owner: User, policy = "skip") {
  const response = await upload(source, owner, { "x-netlore-policy": policy });
  expect(response.status).toBe(200);
  return response.json() as Promise<{ id: string; rows: number; duplicates: number }>;
}

function commit(source: string, owner: User, id: string, policy = "skip") {
  return upload(source, owner, { "x-netlore-policy": policy, "x-netlore-import-key": id });
}

test("requires authentication and origin, validates UTF-8 and limits before writes, and never calls outbound fetch", async () => {
  const fetch = vi.fn(() => { throw new Error("Network calls are disabled in these checks."); });
  vi.stubGlobal("fetch", fetch);
  try {
    expect((await upload("{}", undefined)).status).toBe(401);
    expect((await download()).status).toBe(401);
    expect((await upload("{}", first, { origin: "https://other.example" })).status).toBe(403);
    expect((await upload(Uint8Array.of(0xc0, 0xaf), first)).status).toBe(422);
    expect((await upload(new Uint8Array(MAX_FILE_BYTES + 1), first)).status).toBe(413);
    const invalid = await upload('{"schemaVersion":1,"collections":[],"tags":[],"bookmarks":[{"originalUrl":"https://private.invalid/"}]}', first);
    expect(invalid.status).toBe(422);
    expect(await invalid.text()).not.toContain("https://private.invalid/");
    const html = '<DL><DT><A HREF="http://127.0.0.1:1/read" ICON="https://never.invalid">Private</A></DL>';
    const staged = await upload(html, first, { "x-netlore-format": "html" });
    expect(staged.status).toBe(200);
    const { id } = await staged.json();
    expect((await upload(html, first, { "x-netlore-format": "html", "x-netlore-import-key": id })).status).toBe(200);
    const result = await download(first, "csv");
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.get("content-disposition")).toContain("attachment");
    expect(await result.text()).toContain("http://127.0.0.1:1/read");
    expect(fetch).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

test("batches are private, hash-bound, idempotent under concurrent commits, and duplicates skip or merge", async () => {
  const bundle = emptyBundle();
  bundle.bookmarks.push({ ...blankBookmark("https://private.example/link?utm_source=test"), title: "Original" });
  const source = JSON.stringify(bundle);
  const batch = await preview(source, first);
  expect(batch).toMatchObject({ rows: 1, duplicates: 0 });
  expect(await settings.db.selectFrom("import_batch").selectAll().execute()).toEqual([]);
  expect(await withOwner(settings.db, second.id, (tx) => tx.selectFrom("import_batch").selectAll().execute())).toEqual([]);
  expect((await commit(source, second, batch.id)).status).toBe(409);
  expect((await commit(`${source} `, first, batch.id)).status).toBe(409);
  expect((await commit(source, first, batch.id, "merge")).status).toBe(409);
  const responses = await Promise.all([commit(source, first, batch.id), commit(source, first, batch.id)]);
  for (const response of responses) {
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ rows: 1, duplicates: 0 });
  }
  expect(await (await download(second)).json()).toEqual(emptyBundle());
  bundle.bookmarks.push({ ...blankBookmark("https://private.example/link"), title: "Overwrite", note: "New note", tagIds: ["a"] });
  bundle.tags.push({ id: "a", name: "Reference" });
  const duplicate = JSON.stringify(bundle);
  const skip = await preview(duplicate, first);
  expect(skip.duplicates).toBe(2);
  expect(await (await commit(duplicate, first, skip.id)).json()).toEqual({ rows: 2, duplicates: 2 });
  let exported: TransferBundle = await (await download(first)).json();
  expect(exported.bookmarks.find((row) => row.title === "Original")).toMatchObject({ note: null, tagIds: [] });
  const merge = await preview(duplicate, first, "merge");
  expect((await commit(duplicate, first, merge.id, "merge")).status).toBe(200);
  exported = await (await download(first)).json();
  expect(exported.bookmarks.filter((row) => row.originalUrl.includes("private.example"))).toMatchObject([{ title: "Original", note: "New note", tagIds: ["tag-1"] }]);
});

test("a conflicting merge rolls back created bookmarks, folders, tags, and batch state", async () => {
  const bundle = emptyBundle();
  bundle.tags = Array.from({ length: 21 }, (_, index) => ({ id: `tag-${index}`, name: `Tag ${index}` }));
  bundle.collections.push({ id: "folder", title: "Rollback check", parentId: null, position: 0, createdAt: null });
  bundle.bookmarks = [
    { ...blankBookmark("https://atomic.example/dup"), tagIds: bundle.tags.slice(0, 20).map(({ id }) => id) },
    { ...blankBookmark("https://atomic.example/dup"), tagIds: ["tag-20"] },
    { ...blankBookmark("https://atomic.example/new"), memberships: [{ collectionId: "folder", position: 0 }] },
  ];
  const source = JSON.stringify(bundle);
  const batch = await preview(source, second, "merge");
  expect((await commit(source, second, batch.id, "merge")).status).toBe(409);
  expect(await (await download(second)).json()).toEqual(emptyBundle());
  await withOwner(settings.db, second.id, async (tx) => {
    expect(await tx.selectFrom("private_url").selectAll().execute()).toEqual([]);
    expect(await tx.selectFrom("personal_tag").selectAll().execute()).toEqual([]);
    expect(await tx.selectFrom("import_batch").select("state").where("id", "=", batch.id).executeTakeFirst()).toEqual({ state: "previewed" });
  });
});

test("imports and re-exports 5,000 records with lossless metadata and remapped owner IDs", async () => {
  const bundle = emptyBundle();
  bundle.collections = Array.from({ length: 8 }, (_, index) => ({
    id: `level-${index}`, parentId: index ? `level-${index - 1}` : null, title: `Level ${index}`,
    position: index, createdAt: "2024-01-02T00:00:00.111Z",
  }));
  bundle.tags.push({ id: "tag", name: "Archive" });
  bundle.bookmarks = Array.from({ length: 5000 }, (_, index) => ({
    ...blankBookmark(`https://archive.example/${index}?utm_source=demo`), title: `Archive ${index}`, note: "Private fixture note\nSecond line",
    savedAt: new Date(Date.UTC(2024, 0, 2) + index).toISOString(), updatedAt: new Date(Date.UTC(2024, 0, 3) + index).toISOString(),
    memberships: [{ collectionId: "level-7", position: index }, { collectionId: "level-0", position: index }], tagIds: ["tag"],
  }));
  const source = JSON.stringify(bundle);
  const batch = await preview(source, second);
  expect(batch).toMatchObject({ rows: 5000, duplicates: 0 });
  expect(await (await commit(source, second, batch.id)).json()).toEqual({ rows: 5000, duplicates: 0 });
  const exported = await (await download(second)).text();
  expect(parseTransfer(exported, "json")).toMatchObject({ rows: 5000, errors: 0 });
  const replay = await preview(exported, roundTrip);
  expect(await (await commit(exported, roundTrip, replay.id)).json()).toEqual({ rows: 5000, duplicates: 0 });
  const hash = (text: string) => createHash("sha256").update(text).digest("hex");
  expect(hash(await (await download(roundTrip)).text())).toBe(hash(exported));
  const duplicate = await preview(exported, roundTrip);
  expect(duplicate.duplicates).toBe(5000);
  const secondFolder = await withOwner(settings.db, second.id, (tx) => tx.selectFrom("collection").select("id").limit(1).executeTakeFirstOrThrow());
  expect(await withOwner(settings.db, roundTrip.id, (tx) => tx.selectFrom("collection").select("id").where("id", "=", secondFolder.id).execute())).toEqual([]);
}, 30_000);
