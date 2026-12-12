import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import Discover, { generateMetadata as discoverMetadata } from "../src/app/(public)/discover/page";
import Archive, { generateMetadata as archiveMetadata } from "../src/app/(public)/archive/page";
import Category from "../src/app/(public)/categories/[slug]/page";
import Resource, { generateMetadata as resourceMetadata } from "../src/app/(public)/resources/[slug]/page";
import HallOfFame, { generateMetadata as hallOfFameMetadata } from "../src/app/(public)/culture/hall-of-fame/page";
import sitemap from "../src/app/sitemap";
import { createAppDb, withOwner, type AppDb } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { listDirectory, readPublicResource } from "../src/modules/directory/repository";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { parseDirectorySeed, type DirectorySeed } from "../src/modules/directory/seed-input";
import { changeWatch, listWatches, readWatchPreference, setResourceWatch } from "../src/modules/directory/watchlist";
import { bootstrapOwner } from "../src/modules/platform/access";
import { createAuth } from "../src/modules/platform/auth/auth";
import { emptyTestDatabase } from "./support/postgres";

const boundary = vi.hoisted(() => ({ runtime: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../src/modules/platform/auth/runtime", () => ({ getAuthRuntime: boundary.runtime }));

let ddl: Pool;
let runtime: Pool;
let db: AppDb;
let starter: DirectorySeed;
let ownerHandle: string;
let ownerId: string;
let memberHandle: string;
let memberId: string;
const origin = "http://127.0.0.1:3000";
const params = (slug: string) => Promise.resolve({ slug });

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
  expect(await migrate(ddl)).toContain("008_public_directory.sql");
  db = createAppDb(runtime);
  boundary.runtime.mockReturnValue({ db, pool: runtime });
  vi.stubEnv("APP_ORIGIN", origin);
  starter = parseDirectorySeed(await readFile(new URL("../docs/directory-seed.json", import.meta.url), "utf8"), "2026-12-02");
  const auth = createAuth(runtime, { origin, secret: "directory-integration-test-only-secret", registrationOpen: true });
  const fixture = { name: "Directory fixture", password: "disposable-directory-fixture-password" };
  const [owner, member] = await Promise.all([
    auth.api.signUpEmail({ body: { ...fixture, email: "directory-owner@example.test" } }),
    auth.api.signUpEmail({ body: { ...fixture, email: "directory-member@example.test" } }),
  ]);
  ownerId = owner.user.id;
  memberId = member.user.id;
  const { rows } = await ddl.query<{ id: string; handle: string }>("SELECT id, handle FROM app_user WHERE id IN ($1, $2)", [ownerId, member.user.id]);
  ownerHandle = rows.find((row) => row.id === ownerId)!.handle;
  memberHandle = rows.find((row) => row.id === member.user.id)!.handle;
  expect(await bootstrapOwner(ddl, ownerHandle)).toBe("ok");
}, 20_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await Promise.all([ddl?.end(), runtime?.end()]);
});

test("seed requires a local owner, publishes atomically, and audits only new resources", async () => {
  await expect(publishDirectorySeed(runtime, ownerHandle, starter)).rejects.toThrow("loopback migration role");
  await expect(publishDirectorySeed(ddl, memberHandle, starter)).rejects.toThrow("owner role");
  expect(await listDirectory(db, { query: "" })).toEqual({ items: [], nextCursor: null, categories: [], category: undefined });
  const results = await Promise.all([publishDirectorySeed(ddl, ownerHandle, starter), publishDirectorySeed(ddl, ownerHandle, starter)]);
  expect(results.map((x) => x.published).sort()).toEqual([0, 4]);
  const { rows: audit } = await ddl.query("SELECT actor_id, target_id, value FROM audit_event WHERE action = 'resource.seed'");
  expect(audit).toHaveLength(4);
  expect(audit.every((row) => row.actor_id === ownerId && row.value === "local_seed")).toBe(true);
  const collision = structuredClone(starter);
  collision.categories.unshift({ slug: "rollback-category", parent: null, name: "Rollback category" });
  collision.resources.unshift({ ...starter.resources[0], slug: "created-before-conflict", canonicalUrl: "https://www.iana.org/domains/" });
  collision.resources[1].title = "Conflicting replacement";
  await expect(publishDirectorySeed(ddl, ownerHandle, collision)).rejects.toThrow("only creates new entries");
  expect((await ddl.query("SELECT slug FROM category WHERE slug = 'rollback-category'")).rowCount).toBe(0);
  expect((await ddl.query("SELECT slug FROM resource WHERE slug = 'created-before-conflict'")).rowCount).toBe(0);
});

test("public DTO, search and nested categories contain only selected editorial fields", async () => {
  await withOwner(db, ownerId, async (tx) => {
    const privateUrl = "https://private.invalid/private-canary";
    const { id } = await tx.insertInto("private_url").values({ owner_id: ownerId, normalized_url: privateUrl, host: "private.invalid" })
      .returning("id").executeTakeFirstOrThrow();
    await tx.insertInto("bookmark").values({ owner_id: ownerId, private_url_id: id, original_url: privateUrl, title: "privatesecretcanary", note: "privatesecretnote" }).execute();
  });
  const record = await readPublicResource(db, "mdn-web-docs");
  expect(Object.keys(record!).sort()).toEqual(["alternatives", "canonicalUrl", "categories", "claims", "communityScore", "credits", "description", "history", "host", "id", "revision", "slug", "title"]);
  expect(record).toMatchObject({
    canonicalUrl: "https://developer.mozilla.org/en-US/",
    categories: [{ slug: "web-development" }],
    claims: [{ type: "Reference coverage", observedAt: "2026-12-02", status: "documented" }],
    alternatives: [{ slug: "web-dev" }],
  });
  expect((await listDirectory(db, { query: "selector" }))?.items.map((row) => row.slug)).toEqual([]);
  expect((await listDirectory(db, { query: "selectors" }))?.items.map((row) => row.slug)).toEqual(["mdn-web-docs"]);
  expect((await listDirectory(db, { query: "postgre" }))?.items.map((row) => row.slug)).toEqual(["postgresql-documentation"]);
  for (const query of ["privatesecretcanary", "privatesecretnote", "private.invalid", "%", "_", "' OR 1=1 --"]) {
    expect((await listDirectory(db, { query }))?.items).toEqual([]);
  }
  const parent = await listDirectory(db, { query: "" }, "web-development");
  expect(parent?.items.map((row) => row.slug)).toEqual(["mdn-web-docs", "nu-html-checker", "web-dev"]);
  expect(parent?.categories).toEqual([{ slug: "web-standards", name: "Web standards" }]);
  const decorated = await listDirectory(db, { query: "", decorate: true });
  expect(decorated?.categoryCounts?.["web-development"]).toBe(3);
  expect(decorated?.items.find(({ slug }) => slug === "nu-html-checker")).toMatchObject({
    score: 0, categories: [{ slug: "web-standards" }],
  });
  expect((await listDirectory(db, { query: "outline" }, "web-standards"))?.items.map((row) => row.slug)).toEqual(["nu-html-checker"]);
});

test("database views hide drafts, redactions, stale claims, and hidden alternative targets", async () => {
  const { rows: [draft] } = await ddl.query("INSERT INTO resource(slug, canonical_url, host, title) VALUES ('hidden-draft', 'https://example.org/draft', 'example.org', 'draftsecretcanary') RETURNING id");
  const { rows: [main] } = await ddl.query("SELECT id FROM resource WHERE slug = 'mdn-web-docs'");
  const { rows: [hiddenCategory] } = await ddl.query("INSERT INTO category(slug, name) VALUES ('hidden-category', 'Hidden category') RETURNING id");
  await ddl.query("INSERT INTO resource_category VALUES ($1, $2)", [draft.id, hiddenCategory.id]);
  await ddl.query("INSERT INTO resource_alternative VALUES ($1, 1, $2, 'drafttargetsecretcanary')", [main.id, draft.id]);
  await ddl.query(`INSERT INTO resource_revision(resource_id, revision_no, editorial_snapshot, summary)
    VALUES ($1, 2, '{"schemaVersion":1, "label":"snapshotsecretcanary"}', 'Unpublished revision')`, [main.id]);
  await ddl.query(`INSERT INTO resource_claim(resource_id, revision_no, claim_type, value, evidence_url, observed_at, verification_state)
    VALUES ($1, 2, 'Internal draft claim', 'claimsecretcanary', 'https://example.org/evidence', current_date, 'documented'),
           ($1, 1, 'Uncertain claim', 'uncertaincanary', 'https://example.org/evidence', current_date, 'uncertain')`, [main.id]);

  expect(await readPublicResource(db, "hidden-draft")).toBeNull();
  expect((await readPublicResource(db, "mdn-web-docs"))?.alternatives.map((row) => row.slug)).toEqual(["web-dev"]);
  expect((await readPublicResource(db, "mdn-web-docs"))?.claims.map((row) => row.value)).not.toContain("claimsecretcanary");
  for (const query of ["draftsecretcanary", "drafttargetsecretcanary", "claimsecretcanary", "snapshotsecretcanary", "uncertaincanary"]) {
    expect((await listDirectory(db, { query }))?.items).toEqual([]);
  }
  for (const table of ["resource", "resource_revision", "resource_claim", "category", "resource_alternative"]) {
    await expect(runtime.query(`SELECT * FROM ${table}`)).rejects.toMatchObject({ code: "42501" });
  }
  const { rows: [grant] } = await runtime.query("SELECT has_table_privilege('directory_resource', 'UPDATE') AS can_update");
  expect(grant.can_update).toBe(false);
  await expect(runtime.query("UPDATE directory_resource SET title = 'unauthorized' WHERE slug = 'mdn-web-docs'")).rejects.toMatchObject({ code: "55000" });
  await expect(Resource({ params: params("hidden-draft") })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  await expect(Category({ params: params("hidden-category"), searchParams: Promise.resolve({}) })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  expect(await resourceMetadata({ params: params("mdn-web-docs") })).toMatchObject({ title: "MDN Web Docs | NetLore", alternates: { canonical: new URL(`${origin}/resources/mdn-web-docs`) } });
  expect(await discoverMetadata({ searchParams: Promise.resolve({ q: "MDN" }) })).toMatchObject({ robots: { index: false }, alternates: { canonical: new URL(`${origin}/discover`) } });
  expect(await Discover({ searchParams: Promise.resolve({}) })).toBeDefined();
  const archiveQuery = { params: Promise.resolve({}), searchParams: Promise.resolve({ q: "MDN & CSS" }) };
  expect(await archiveMetadata(archiveQuery)).toMatchObject({
    robots: { index: false }, alternates: { canonical: new URL(origin + "/archive") },
  });
  const archiveHtml = renderToStaticMarkup(await Archive(archiveQuery));
  expect(archiveHtml).toContain('action="/archive"');
  expect(archiveHtml).toContain('href="/discover?q=MDN+%26+CSS"');
  expect(archiveHtml).toContain("No published archive entries match this search.");
  const directoryHtml = renderToStaticMarkup(await Discover({ searchParams: Promise.resolve({ q: "MDN" }) }));
  expect(directoryHtml).toContain('href="/archive?q=MDN"');
  expect(directoryHtml).toContain("MDN Web Docs");
  const urls = (await sitemap()).map((row) => row.url);
  expect(urls.map((url) => new URL(url).pathname).filter((path) => path.startsWith("/docs")).sort()).toEqual([
    "/docs", "/docs/account", "/docs/archive", "/docs/contributors", "/docs/creators", "/docs/discover", "/docs/fandoms", "/docs/library", "/docs/mutuals", "/docs/platform", "/docs/staff", "/docs/starter-packs", "/docs/tools",
  ]);
  expect(urls.map((url) => new URL(url).pathname).some((path) => path.startsWith("/mutuals"))).toBe(false);
  expect(urls).toContain(`${origin}/resources/mdn-web-docs`);
  expect(urls).toContain(`${origin}/categories/web-standards`);
  expect(urls).toContain(`${origin}/archive`);
  expect(urls).toContain(origin + "/fandoms");
  expect(urls).toContain(origin + "/lost-and-found");
  expect(urls).not.toContain(origin + "/shared");
  expect(urls).not.toContain(origin + "/account/fandoms");
  expect(urls).toContain(`${origin}/culture/ratios`);
  expect(urls).toContain(`${origin}/culture/hall-of-fame`);
  expect(urls).toContain(`${origin}/culture/rewind`);
  expect(urls).toContain(`${origin}/culture/graveyard`);
  expect(urls).not.toContain(`${origin}/culture/notable`);
  const hallParams = { params: Promise.resolve({}), searchParams: Promise.resolve({ limit: "20" }) };
  expect(await HallOfFame(hallParams)).toBeDefined();
  expect(await hallOfFameMetadata(hallParams)).toMatchObject({
    robots: { index: false }, alternates: { canonical: new URL(origin + "/culture/hall-of-fame") },
  });
  expect(urls.some((url) => {
    const { pathname, search } = new URL(url);
    return /hidden-|^\/(?:library|admin)(?:\/|$)/.test(pathname) || search !== "";
  })).toBe(false);

  await ddl.query("UPDATE resource SET state = 'unpublished' WHERE slug = 'web-dev'");
  expect(await readPublicResource(db, "web-dev")).toBeNull();
  expect((await readPublicResource(db, "mdn-web-docs"))?.alternatives).toEqual([]);
  expect((await sitemap()).some(({ url }) => url.endsWith("/resources/web-dev"))).toBe(false);
  await ddl.query("UPDATE resource SET state = 'redacted' WHERE slug = 'nu-html-checker'");
  expect((await sitemap()).some(({ url }) => /web-standards|nu-html-checker/.test(url))).toBe(false);
});

test("database constraints protect revision identity and category hierarchy", async () => {
  await expect(ddl.query(`INSERT INTO resource(slug, canonical_url, host, title, description, state, current_revision_no)
    VALUES ('borrowed-revision', 'https://example.org/borrowed', 'example.org', 'Invalid', 'Invalid', 'published', 1)`))
    .rejects.toMatchObject({ code: "23503", constraint: "resource_current_revision_fk" });
  await expect(ddl.query(`UPDATE category SET parent_id = (SELECT id FROM category WHERE slug = 'web-standards') WHERE slug = 'web-development'`))
    .rejects.toMatchObject({ code: "23514", constraint: "category_tree_cycle" });
  let parent: string | null = null;
  for (let i = 1; i <= 8; i++) {
    const { rows }: { rows: { id: string }[] } = await ddl.query("INSERT INTO category(parent_id, slug, name) VALUES ($1, $2, $2) RETURNING id", [parent, `test-depth-${i}`]);
    parent = rows[0].id;
  }
  await expect(ddl.query("INSERT INTO category(parent_id, slug, name) VALUES ($1, 'too-deep', 'Too deep')", [parent]))
    .rejects.toMatchObject({ code: "23514", constraint: "category_tree_depth" });
});

test("search results page with a stable slug cursor", async () => {
  await ddl.query(`WITH inserted AS (
    INSERT INTO resource(slug, canonical_url, host, title, description, state, current_revision_no)
    SELECT 'page-' || lpad(i::text, 2, '0'), 'https://example.org/paging/' || i, 'example.org', 'pagingcanary', 'Search fixture', 'published', 1
    FROM generate_series(1, 27) i RETURNING id, slug
  ) INSERT INTO resource_revision(resource_id, revision_no, editorial_snapshot, summary, published_at)
    SELECT id, 1, '{"schemaVersion":1}', 'Pagination fixture',
      timestamptz '2030-01-01 00:00:00Z' + greatest(0, 25 - substring(slug from 6)::int) * interval '1 microsecond'
    FROM inserted`);
  const first = await listDirectory(db, { query: "pagingcanary" });
  expect(first?.items).toHaveLength(25);
  expect(first?.nextCursor).toBe("page-25");
  const second = await listDirectory(db, { query: "pagingcanary", after: first?.nextCursor ?? undefined });
  expect(second?.items.map((row) => row.slug)).toEqual(["page-26", "page-27"]);
  expect(second?.nextCursor).toBeNull();

  await ddl.query(`WITH unrelated AS (
    INSERT INTO resource(slug, canonical_url, host, title, description, state, current_revision_no)
    VALUES ('same-date-unrelated', 'https://example.org/unrelated', 'example.org', 'Unrelated resource', 'Another fixture', 'published', 1)
    RETURNING id
  ) INSERT INTO resource_revision(resource_id, revision_no, editorial_snapshot, summary, published_at)
    SELECT id, 1, '{"schemaVersion":1}', 'Unrelated fixture', timestamptz '2030-01-01 00:00:00Z' FROM unrelated`);
  const latest = await listDirectory(db, { query: "pagingcanary", sort: "recent" });
  expect(latest?.items[0]).toMatchObject({ slug: "page-01", publishedAt: "2030-01-01T00:00:00.000024Z" });
  expect(latest?.nextCursor).toBe("2030-01-01T00:00:00.000000Z~page-25");
  const latestNext = await listDirectory(db, { query: "pagingcanary", sort: "recent", after: latest?.nextCursor ?? undefined });
  expect(latestNext?.items.map(({ slug }) => slug)).toEqual(["page-26", "page-27"]);
});

test("watchlists reject hidden resources and isolate owner reads and mutations", async () => {
  const published = await readPublicResource(db, "page-01");
  expect(published).toBeTruthy();
  const id = published!.id;
  expect(await setResourceWatch(db, ownerId, "page-01", true)).toBe(true);
  expect(await readWatchPreference(db, ownerId, id)).toBe(true);
  expect((await listWatches(db, memberId)).rows).toEqual([]);
  expect((await runtime.query("SELECT * FROM public.resource_watch")).rows).toEqual([]);

  await changeWatch(db, memberId, id, "pause");
  await changeWatch(db, memberId, id, "remove");
  expect(await readWatchPreference(db, ownerId, id)).toBe(true);
  await expect(withOwner(db, memberId, (tx) =>
    tx.insertInto("resource_watch").values({ user_id: ownerId, resource_id: id }).execute(),
  )).rejects.toMatchObject({ code: "42501" });

  await changeWatch(db, ownerId, id, "pause");
  expect(await setResourceWatch(db, ownerId, "page-01", true)).toBe(true);
  expect(await readWatchPreference(db, ownerId, id)).toBe(false);
  await ddl.query("UPDATE public.resource SET state='unpublished' WHERE id=$1", [id]);
  expect(await setResourceWatch(db, memberId, "page-01", true)).toBe(false);
  await expect(withOwner(db, memberId, (tx) =>
    tx.insertInto("resource_watch").values({ user_id: memberId, resource_id: id }).execute(),
  )).rejects.toMatchObject({ code: "42501" });
  expect((await listWatches(db, ownerId)).rows[0]).toMatchObject({ resourceId: id, title: null, slug: null });
  await changeWatch(db, ownerId, id, "remove");
  expect((await listWatches(db, ownerId)).rows).toEqual([]);
});
