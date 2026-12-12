import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAppDb } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { normalizePrivateUrl } from "../src/shared/private-url";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";
import { exportEditorialCatalog } from "../src/modules/editorial/catalog-export";
import { catalogDigest, parseEditorialCatalog } from "../src/modules/editorial/catalog-format";
import { transferEditorialCatalog } from "../src/modules/editorial/catalog-import";
import { fandomStaff } from "../src/modules/fandoms/repository";
import { saveBookmark } from "../src/modules/library/repository";
import { createAuth } from "../src/modules/platform/auth/auth";
import { bootstrapOwner } from "../src/modules/platform/access";
import { emptyTestDatabase } from "./support/postgres";

let source: Awaited<ReturnType<typeof emptyTestDatabase>>;
let target: typeof source;
const origin = "http://127.0.0.1:3000";
const password = "isolated-catalog-test-password";
const secret = "isolated-catalog-test-secret-with-32-characters";
async function account(database: typeof source, name: string, owner = false) {
  const auth = createAuth(database.runtime, { origin, secret, registrationOpen: true });
  const body = { email: name + "@example.test", password, name };
  const { user } = await auth.api.signUpEmail({ body });
  const response = await auth.api.signInEmail({ body, asResponse: true });
  const cookie = response.headers.getSetCookie()[0].split(";")[0];
  const active = await auth.api.getSession({ headers: new Headers({ cookie }) });
  const { rows: [row] } = await database.ddl.query("SELECT handle FROM public.app_user WHERE id=$1", [user.id]);
  if (owner) expect(await bootstrapOwner(database.ddl, row.handle)).toBe("ok");
  return { id: user.id, session: active!.session.id, handle: row.handle };
}

async function value(pool: Pool, sql: string, values: unknown[]) {
  return (await pool.query<{ value: string }>(sql, values)).rows[0].value;
}

beforeAll(async () => {
  const derive = (raw: string | undefined) => {
    const url = new URL(raw!);
    if (url.pathname !== "/netlore_test_catalog") throw new Error("Catalog transfer tests require the disposable catalog source.");
    url.pathname += "_target";
    return url.href;
  };
  source = await emptyTestDatabase();
  target = await emptyTestDatabase(derive(process.env.TEST_DATABASE_URL), derive(process.env.TEST_RUNTIME_DATABASE_URL));
  await Promise.all([migrate(source.ddl), migrate(target.ddl)]);
}, 30_000);
afterAll(async () => Promise.all([source?.ddl.end(), source?.runtime.end(), target?.ddl.end(), target?.runtime.end()]));

test("public catalog transfer confines source data and resumes as authenticated drafts on a fresh target", async () => {
  const author = await account(source, "Source-private-email", true);
  const owner = await account(target, "Target-owner", true);
  const member = await account(target, "Target-member");
  const seed = parseDirectorySeed(await readFile(new URL("../docs/directory-seed.json", import.meta.url), "utf8"), "2026-12-02");
  await publishDirectorySeed(source.ddl, author.handle, seed);
  const privateUrl = normalizePrivateUrl("https://example.org/catalog-private-record")!;
  expect((await saveBookmark(createAppDb(source.runtime), author.id, { ...privateUrl, title: "Private record", note: "Private note" })).outcome).toBe("saved");

  const fandomChange = (pool: Pool, session: string, operation: string, slug: string, head: number | null, body: object = {}) =>
    value(pool, "SELECT public.fandom_mutate($1,$2,$3,$4,$5) AS value", [session, operation, slug, head, body]);
  const draft = { title: "Catalog fixture", summary: "Catalog summary", introduction: "Published editorial context",
    category: "testing", aliases: ["Catalog alias"], tags: ["catalog-tag"] };
  expect(await fandomChange(source.runtime, author.session, "category", "testing", null, { name: "Testing" })).toBe("ok");
  expect(await fandomChange(source.runtime, author.session, "tag", "catalog-tag", null, { name: "Catalog tag" })).toBe("ok");
  expect(await fandomChange(source.runtime, author.session, "create", "source-draft", null, { ...draft, title: "Hidden draft", aliases: [] })).toBe("ok");
  expect(await fandomChange(source.runtime, author.session, "create", "catalog-fixture", null, draft)).toBe("ok");
  expect(await fandomChange(source.runtime, author.session, "publish", "catalog-fixture", 1)).toBe("ok");
  const resource = seed.resources[0].slug;
  const archive = { title: "Portable Archive entry", summary: "Documented editorial record",
    sources: [{ url: "https://example.org/source", context: "Published reference", observed: "2026-12-01", availability: "available" }],
    events: [], origin: { status: "unknown", justification: "", source: null } };
  expect(await value(source.runtime, "SELECT public.propose_archive($1,'catalog-archive','trend',true,NULL,$2,$3) AS value",
    [author.session, randomUUID(), archive])).toBe("saved");
  expect(await value(source.runtime, "SELECT public.decide_archive($1,'catalog-archive',1,'publish') AS value", [author.session])).toBe("ok");
  expect(await fandomChange(source.runtime, author.session, "propose", "catalog-fixture", 1, { kind: "resource", reference: resource, spoiler: true })).toBe("ok");
  const sourceLink = (await fandomStaff(source.runtime, author.session, "catalog-fixture", null, false))!.links[0];
  expect(await fandomChange(source.runtime, author.session, "approve", "catalog-fixture", 1, { kind: "resource", id: sourceLink.id, token: sourceLink.token })).toBe("ok");
  const creator = { title: "Portable Creator", summary: "Public creator summary", description: "Public creator bio", aliases: [],
    classifications: ["educator"], tags: [], accounts: [{ platform: "website", url: "https://example.org/creator", handle: "creator", primary: true, observed: "2026-12-01" }],
    evidence: [{ url: "https://example.org/source", note: "Public evidence" }], links: [{ kind: "archive", slug: "catalog-archive" }] };
  const creatorCommand = "SELECT public.creator_mutate($1,$2,'catalog-creator',$3,$4) AS value";
  expect(await value(source.runtime, creatorCommand, [author.session, "create", null, creator])).toBe("ok");
  expect(await value(source.runtime, creatorCommand, [author.session, "publish", 1, {}])).toBe("ok");
  const pack = { title: "Portable Starter Pack", description: "Published pack context", banner: "atlas", fandom: "catalog-fixture", tags: ["catalog-tag"],
    items: [{ kind: "creator", slug: "catalog-creator" }, { kind: "resource", slug: resource }] };
  const packCommand = "SELECT public.starter_pack_mutate($1,$2,'catalog-pack',$3,$4) AS value";
  expect(await value(source.runtime, packCommand, [author.session, "create", null, pack])).toBe("ok");
  expect(await value(source.runtime, packCommand, [author.session, "publish", 1, {}])).toBe("ok");
  const catalog = parseEditorialCatalog(JSON.parse(JSON.stringify(await exportEditorialCatalog(source.runtime))));
  const json = JSON.stringify(catalog);
  for (const privateData of [author.handle, author.id, author.session, "source-draft", "catalog-private-record", "Private note"]) {
    expect(json).not.toContain(privateData);
  }
  expect(catalog.resources).toHaveLength(seed.resources.length);
  expect(catalog.fandoms).toMatchObject([{ slug: "catalog-fixture", draft: { aliases: ["Catalog alias"] } }]);
  expect(catalog.fandoms[0].links).toEqual([{ kind: "resource", slug: resource, spoiler: true }]);
  expect(catalog.archive).toMatchObject([{ slug: "catalog-archive", document: archive }]);
  expect(catalog.creators).toMatchObject([{ slug: "catalog-creator", draft: creator }]);
  expect(catalog.packs).toEqual([{ slug: "catalog-pack", draft: pack }]);
  const confirm = catalogDigest(catalog);
  await expect(transferEditorialCatalog(target.runtime, member.session, catalog, { confirm, limit: 50 })).rejects.toThrow("Owner or Admin");
  await expect(transferEditorialCatalog(target.runtime, owner.session, catalog, { confirm: "wrong", limit: 50 })).rejects.toThrow("Confirmation");
  const plan = await transferEditorialCatalog(target.runtime, owner.session, catalog, { limit: 50 });
  expect(plan.rows.some(({ outcome }) => outcome === "ready")).toBe(true);
  expect((await target.ddl.query("SELECT * FROM public.resource_submission")).rowCount).toBe(0);
  const applied = await transferEditorialCatalog(target.runtime, owner.session, catalog, { confirm, limit: 50 });
  expect(applied.rows.filter(({ kind, outcome }) => kind === "resource" && outcome === "proposed")).toHaveLength(seed.resources.length);
  expect((await exportEditorialCatalog(target.runtime)).resources).toHaveLength(0);
  expect((await exportEditorialCatalog(target.runtime)).fandoms).toHaveLength(0);
  const repeat = await transferEditorialCatalog(target.runtime, owner.session, catalog, { confirm, limit: 50 });
  expect(repeat.rows.some(({ outcome }) => outcome === "proposed" || outcome === "created")).toBe(false);
  expect((await target.ddl.query("SELECT * FROM public.resource_submission WHERE state='pending'")).rowCount).toBe(seed.resources.length);
  expect(applied.rows).toContainEqual({ kind: "creator", slug: "catalog-creator", outcome: "waiting_for_publication" });
  expect(applied.rows).toContainEqual({ kind: "pack", slug: "catalog-pack", outcome: "waiting_for_publication" });
  expect(await value(target.runtime, "SELECT public.decide_archive($1,'catalog-archive',1,'publish') AS value", [owner.session])).toBe("ok");
  const creatorPass = await transferEditorialCatalog(target.runtime, owner.session, catalog, { confirm, limit: 50 });
  expect(creatorPass.rows).toContainEqual({ kind: "creator", slug: "catalog-creator", outcome: "proposed" });
  expect((await exportEditorialCatalog(target.runtime)).creators).toEqual([]);
  expect(() => parseEditorialCatalog({ ...catalog, resources: [...catalog.resources, catalog.resources[0]] })).toThrow("Duplicate");
}, 25_000);
