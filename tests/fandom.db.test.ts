import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { generateMetadata } from "../src/app/(public)/fandoms/[slug]/page";
import sitemap from "../src/app/sitemap";
import { createAppDb, withOwner, type AppDb } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { readArchive } from "../src/modules/archive/repository";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { readPublicResource } from "../src/modules/directory/repository";
import { readFandomFilters } from "../src/modules/fandoms/input";
import { changeFandomFollow, fandomPaths, fandomStaff, fandomsForRecord, listFandoms, readFandom,
  readFandomFollows } from "../src/modules/fandoms/repository";
import { fandomManagementAccess, loadFandomFeed, loadFollowedCards, revealFandomCard } from "../src/modules/fandoms/repository";
import { listFandomManagement, pendingFandomAssociations } from "../src/modules/fandoms/repository";
import { changeCreator, creatorPaths, creatorStaff, listCreators, readCreator } from "../src/modules/creators/repository";
import { bootstrapOwner, platformContext } from "../src/modules/platform/access";
import { createAuth } from "../src/modules/platform/auth/auth";
import { handleAccountArchive } from "../src/modules/platform/release/account-requests";
import { emptyTestDatabase } from "./support/postgres";
import { listPublishedRecords } from "../src/modules/published-records";
import { importFandomContent, parseContentManifest } from "../src/modules/fandoms/content-import";
import { bulkBatchId, runBulkContent } from "../src/modules/fandoms/bulk-content";
import { loadBulkReview, reviewBulkSelection } from "../src/modules/fandoms/bulk-review";
import { readInitialContent } from "../src/modules/fandoms/initial-content";
import { addCircle, attachMutual, createMutual, deleteCircle, deleteMutual, detachMutual, editMutual, listMutuals,
  deleteObservation, mutualOptions, readCircles, readMutual, readMutualHistory, saveObservation, setMutualAccount } from "../src/modules/mutuals/repository";
import { parseMutualAccount, readMutualDetails, readObservation } from "../src/modules/mutuals/input";
import { saveBookmark } from "../src/modules/library/repository";
import { normalizePrivateUrl } from "../src/shared/private-url";
import { changeReminder, readDueReminders, saveReminder, setContactArchived } from "../src/modules/mutuals/reminders";
import { readOrbit } from "../src/modules/mutuals/orbit";
import { importMutualTransfer, parseMutualTransfer } from "../src/modules/mutuals/transfer";
import { listPacks, mutatePack, packPaths, packTags, readPack, staffPacks, type StaffPack } from "../src/modules/starter-packs/repository";
import { readCommunityQueue, readOwnReports, reportOptions } from "../src/modules/moderation/repository";
import { searchPublic } from "../src/modules/search/public";
import { searchPersonal } from "../src/modules/search/personal";
import { relatedCommunity } from "../src/modules/related-community";
import { loadPublicGraph } from "../src/modules/public-graph/repository";
import { readPublishedShare } from "../src/modules/sharing/published";
import { changeRecommendationPreference, ownerRecommendations, publicRecommendations } from "../src/modules/recommendations/repository";
import { sql } from "kysely";

const boundary = vi.hoisted(() => ({ runtime: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../src/modules/platform/auth/runtime", () => ({ getAuthRuntime: boundary.runtime }));

type Actor = { id: string; handle: string; session: string; cookie: string };
const origin = "http://127.0.0.1:3000";
const secret = "fandom-isolated-integration-secret";
let ddl: Pool;
let pool: Pool;
let db: AppDb;
let auth: ReturnType<typeof createAuth>;
let owner: Actor;
let editor: Actor;
let scoped: Actor;
let other: Actor;

async function account(name: string, role?: "editor" | "owner") {
  const response = await auth.api.signUpEmail({ body: { name, email: name + "@example.test", password: "fandom-fixture-password" }, asResponse: true });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  if (!cookie) throw new Error("Missing in-test session");
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error("Fixture session is invalid");
  const id = session.user.id;
  const { rows: [profile] } = await ddl.query<{ handle: string }>("SELECT handle FROM app_user WHERE id=$1", [id]);
  if (role === "owner") expect(await bootstrapOwner(ddl, profile.handle)).toBe("ok");
  if (role === "editor") await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES ($1,'editor')", [id]);
  return { id, handle: profile.handle, cookie, session: session.session.id };
}

async function verify(actor: Actor) {
  await ddl.query("UPDATE auth_user SET two_factor_enabled=true WHERE id=$1", [actor.id]);
  const { rows: [factor] } = await ddl.query<{ id: string }>(
    "INSERT INTO auth_two_factor(id,secret,backup_codes,user_id,verified) VALUES($1,'fixture','fixture',$2,true) RETURNING id", [randomUUID(), actor.id],
  );
  await ddl.query("INSERT INTO staff_mfa_proof(session_id,factor_id,method) VALUES($1,$2,'totp')", [actor.session, factor.id]);
}

function freshness(actor: Actor, stale = false) {
  return ddl.query("UPDATE staff_mfa_proof SET verified_at=now()-make_interval(mins=>$2) WHERE session_id=$1", [actor.session, stale ? 6 : 0]);
}

async function command(sql: string, values: unknown[]) {
  const { rows: [row] } = await pool.query<{ value: string }>(sql, values);
  return row.value;
}

function mutate(actor: Actor, operation: string, slug: string, head: number | null, payload: object = {}) {
  return command("SELECT public.fandom_mutate($1,$2,$3,$4,$5) AS value", [actor.session, operation, slug, head, payload]);
}

const draft = { title: "Science fiction", summary: "Fiction and technology discussions", introduction: "Curated editorial guide",
  category: "fiction", aliases: ["sci-fi"], tags: ["literature"] };

beforeAll(async () => {
  ({ ddl, runtime: pool } = await emptyTestDatabase());
  expect(await migrate(ddl)).toContain("038_recommendation_preferences.sql");
  db = createAppDb(pool);
  boundary.runtime.mockReturnValue({ db, pool });
  vi.stubEnv("APP_ORIGIN", origin);
  auth = createAuth(pool, { origin, secret, registrationOpen: true });
  [owner, editor, scoped, other] = await Promise.all([account("fandom-owner", "owner"), account("fandom-editor", "editor"),
    account("fandom-scoped"), account("fandom-other")]);
  expect(await command("SELECT public.set_editorial_publication_policy($1,false) AS value", [owner.session])).toBe("ok");
  await Promise.all([verify(owner), verify(editor), verify(other)]);
  const directory = await readFile(new URL("../docs/directory-seed.json", import.meta.url), "utf8");
  await publishDirectorySeed(ddl, owner.handle, parseDirectorySeed(directory, "2026-12-02"));
  expect(await mutate(owner, "category", "fiction", null, { name: "Fiction" })).toBe("ok");
  expect(await mutate(owner, "tag", "literature", null, { name: "Literature" })).toBe("ok");
}, 20000);

afterAll(async () => { vi.unstubAllEnvs(); await Promise.all([ddl?.end(), pool?.end()]); });

test("content import plans read-only, preserves an existing draft, and is idempotent", async () => {
  const manifest = parseContentManifest(await readFile(new URL("../docs/content/gintama.json", import.meta.url), "utf8"), "2026-12-04");
  expect(await mutate(editor, "create", "gintama", null, { ...draft, aliases: [], title: "Gintama", introduction: "Existing editorial work" })).toBe("ok");
  const plan = await importFandomContent(pool, owner.session, manifest);
  expect(plan).toContainEqual(expect.objectContaining({ kind: "fandom", slug: "gintama", status: "reused" }));
  expect(plan.some(({ status }) => status === "would_create")).toBe(true);
  expect(await ddl.query("SELECT 1 FROM netlore_fandom.category WHERE slug='anime-manga'").then(({ rowCount }) => rowCount)).toBe(0);
  await expect(importFandomContent(pool, other.session, manifest, true)).rejects.toThrow("owner or administrator");
  const applied = await importFandomContent(pool, owner.session, manifest, true);
  expect(applied.filter(({ kind, status }) => kind === "resource" && status === "created")).toHaveLength(4);
  expect(applied.filter(({ kind, status }) => kind === "archive" && status === "created")).toHaveLength(2);
  expect(applied).toContainEqual(expect.objectContaining({ kind: "creator", status: "created" }));
  expect(await fandomStaff(pool, owner.session, "gintama", null, false)).toMatchObject({ head: 1, introduction: "Existing editorial work" });
  expect(await readFandom(pool, "gintama")).toBeNull();
  expect(await readCreator(pool, "gintama-official-channel")).toBeNull();
  expect((await importFandomContent(pool, owner.session, manifest, true)).some(({ status }) => status === "created")).toBe(false);
  const conflict = { ...manifest, tags: [...manifest.tags, { slug: "rollback-fixture", name: "Rollback fixture", aliases: [] }],
    creators: [{ ...manifest.creators[0], profile: { ...manifest.creators[0].profile,
      accounts: [{ ...manifest.creators[0].profile.accounts[0], url: "https://youtube.com/@distinct-fixture" }] } }] };
  await expect(importFandomContent(pool, owner.session, conflict, true)).rejects.toThrow("rolled back");
  expect(await ddl.query("SELECT 1 FROM netlore_fandom.tag WHERE slug='rollback-fixture'").then(({ rowCount }) => rowCount)).toBe(0);
});

test("multilingual draft labels and artwork publish independently and the picker reads only published catalogs", async () => {
  expect(await mutate(owner, "tag", "art-jp", null, { name: "美術" })).toBe("ok");
  expect(await mutate(owner, "tag", "art-other", null, { name: "美術" })).toBe("duplicate");
  const addAlias = (actor: Actor) => command("SELECT public.add_fandom_tag_alias($1,$2,$3) AS value", [actor.session, "art-jp", "绘画"]);
  expect(await addAlias(other)).toBe("denied");
  expect(await addAlias(owner)).toBe("ok");
  expect(await addAlias(owner)).toBe("unchanged");
  const appearance = { accent: "#7DD3FC", banner: "japanese-waves", icon: "text:銀", pattern: "waves" };
  expect(await mutate(editor, "create", "multilingual-fixture", null, {
    ...draft, title: "銀魂", aliases: ["万事屋", "Gin Tama"], tags: ["art-jp"], appearance,
  })).toBe("ok");
  expect(await mutate(editor, "create", "alias-conflict", null, { ...draft, aliases: ["GIN TAMA"] })).toMatch(/^(duplicate|invalid)$/);
  expect(await mutate(editor, "publish", "multilingual-fixture", 1)).toBe("denied");
  expect((await listFandoms(pool, readFandomFilters({ q: "銀魂" }))).rows).toEqual([]);
  expect(await mutate(owner, "publish", "multilingual-fixture", 1)).toBe("ok");
  for (const q of ["銀魂", "万事", "gin tama", "美術", "绘画"]) {
    expect((await listFandoms(pool, readFandomFilters({ q }))).rows).toMatchObject([{ slug: "multilingual-fixture", appearance }]);
  }
  expect(await listPublishedRecords(pool, "resource", "mdn-web-docs")).toMatchObject([{ slug: "mdn-web-docs" }]);
  expect(await listPublishedRecords(pool, "archive", "multilingual-fixture")).toEqual([]);
  expect(await mutate(owner, "withdraw", "multilingual-fixture", 1)).toBe("ok");
});

const metadata = (slug: string) => generateMetadata({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });

test("drafts and reserved aliases are private, publication is independent, and concurrent edits are fenced", async () => {
  expect(await mutate(other, "create", "outsider", null, draft)).toBe("denied");
  expect(await mutate(editor, "create", "manage", null, draft)).toBe("invalid");
  expect(await mutate(editor, "create", "bad-category", null, { ...draft, category: "missing" })).toBe("invalid");
  expect(await mutate(editor, "create", "bad-tags", null, { ...draft, tags: {} })).toBe("invalid");
  expect(await mutate(editor, "create", "science-fiction", null, draft)).toBe("ok");
  expect(await listFandomManagement(pool, editor.session, "SCIENCE", "draft", "fiction")).toMatchObject({ count: 1, rows: [{ slug: "science-fiction", state: "draft" }] });
  expect(await listFandomManagement(pool, other.session, "SCIENCE")).toBeNull();
  expect(await mutate(editor, "edit", "science-fiction", 1, { ...draft, appearance: { accent: "arbitrary" } })).toBe("invalid");
  expect(await mutate(editor, "create", "science-fiction", null, draft)).toBe("duplicate");
  expect(await mutate(editor, "create", "sci-fi", null, { ...draft, aliases: [] })).toBe("duplicate");
  expect(await fandomStaff(pool, editor.session, "sci-fi", null, false)).toBeNull();
  expect(await listFandoms(pool, readFandomFilters({ q: "sci fi" }))).toMatchObject({ rows: [], categories: [] });
  expect(await readFandom(pool, "science-fiction")).toBeNull();
  expect(await fandomPaths(pool)).toEqual([]);
  await expect(metadata("science-fiction")).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  expect((await sitemap()).map(({ url }) => url)).not.toContain(origin + "/fandoms/science-fiction");
  await expect(pool.query("SELECT * FROM netlore_fandom.revision")).rejects.toMatchObject({ code: "42501" });
  expect(await mutate(editor, "publish", "science-fiction", 1)).toBe("denied");
  expect(await mutate(owner, "create", "owner-draft", null, { ...draft, aliases: [] })).toBe("ok");
  expect(await mutate(owner, "publish", "owner-draft", 1)).toBe("self_review");
  expect(await mutate(owner, "publish", "science-fiction", 1)).toBe("ok");
  expect(await fandomPaths(pool)).toEqual(["/fandoms/science-fiction"]);
  expect(await metadata("science-fiction")).toMatchObject({ title: "Science fiction | NetLore" });
  expect((await sitemap()).map(({ url }) => url)).toContain(origin + "/fandoms/science-fiction");
  expect(await listFandoms(pool, readFandomFilters({ q: "sci fi", category: "fiction" }))).toMatchObject({ rows: [{ slug: "science-fiction" }] });
  expect(await listFandoms(pool, readFandomFilters({ q: "literature" }))).toMatchObject({ rows: [{ slug: "science-fiction" }] });
  expect(await listFandoms(pool, readFandomFilters({ tag: "literature", category: "fiction" }))).toMatchObject({ rows: [{ slug: "science-fiction" }] });
  expect((await listFandoms(pool, readFandomFilters({ q: "sci fi", category: "missing" }))).rows).toEqual([]);
  expect(await readFandom(pool, "sci-fi")).toBeNull();
  expect(await readFandom(pool, "science-fiction")).toMatchObject({ tags: ["Literature"], revision: 1, authorHandle: null });
  const edits = await Promise.all(["New introduction one", "New introduction two"].map((introduction) =>
    mutate(editor, "edit", "science-fiction", 1, { ...draft, introduction, appearance: { accent: "teal" } })));
  expect(edits.sort()).toEqual(["conflict", "ok"]);
  expect(await readFandom(pool, "science-fiction")).toMatchObject({ revision: 1, introduction: draft.introduction });
  expect(await readFandom(pool, "science-fiction")).toMatchObject({ appearance: { accent: "auto" } });
  expect(await mutate(owner, "publish", "science-fiction", 1)).toBe("conflict");
  expect(await mutate(owner, "publish", "science-fiction", 2)).toBe("ok");
  expect(await readFandom(pool, "science-fiction")).toMatchObject({ appearance: { accent: "teal" } });
});

test("scoped moderation works without account MFA and grants no other community or platform access", async () => {
  expect(await mutate(editor, "assign", "science-fiction", 2, { handle: scoped.handle })).toBe("denied");
  expect(await mutate(owner, "assign", "science-fiction", 2, { handle: scoped.handle })).toBe("ok");
  expect(await fandomStaff(pool, scoped.session, "science-fiction", null, true)).toMatchObject({ canPublish: false });
  expect(await platformContext(pool, scoped.session)).toMatchObject({ staff_role: "member" });
  expect(await fandomManagementAccess(pool, scoped.session, "science-fiction")).toBe("assigned");
  expect(await fandomManagementAccess(pool, other.session, "science-fiction")).toBeNull();
  expect(await fandomStaff(pool, scoped.session, null, null, true)).toMatchObject({ rows: [{ slug: "science-fiction" }] });
  expect(await fandomStaff(pool, scoped.session, "science-fiction", null, true)).toMatchObject({ canManage: false, canPublish: false, moderators: [] });
  expect(await fandomStaff(pool, other.session, null, null, true)).toBeNull();
  expect(await fandomStaff(pool, scoped.session, "owner-draft", null, true)).toBeNull();
  expect(await mutate(scoped, "edit", "owner-draft", 1, draft)).toBe("denied");
  expect(await mutate(scoped, "withdraw", "science-fiction", 2)).toBe("denied");
  expect(await mutate(scoped, "edit", "science-fiction", 2, { ...draft, aliases: [] })).toBe("ok");
  expect(await mutate(scoped, "publish", "science-fiction", 3)).toBe("denied");
  expect(await mutate(owner, "publish", "science-fiction", 3)).toBe("ok");
  expect((await listFandoms(pool, readFandomFilters({ q: "sci fi" }))).rows).toEqual([]);
  expect(await mutate(editor, "create", "sci-fi", null, { ...draft, aliases: [] })).toBe("duplicate");
});

test("typed proposals are independent, cannot duplicate or replay, and track record publication", async () => {
  const slug = "science-fiction";
  const archive = "fandom-archive-fixture";
  const propose = "SELECT public.propose_archive($1,$2,'trend',true,NULL,$3,$4) AS value";
  const decide = "SELECT public.decide_archive($1,$2,1,$3) AS value";
  expect(await command(propose, [editor.session, archive, randomUUID(), { title: "Fiction timeline", summary: "Recorded context",
    sources: [], events: [], origin: { status: "unknown", justification: "", source: null } }])).toBe("saved");
  expect(await command(decide, [owner.session, archive, "publish"])).toBe("ok");
  const payload = { kind: "resource", reference: "mdn-web-docs", spoiler: true };
  expect(await mutate(scoped, "propose", slug, 3, { ...payload, reference: "missing" })).toBe("invalid");
  expect((await Promise.all([1, 2].map(() => mutate(scoped, "propose", slug, 3, payload)))).sort()).toEqual(["duplicate", "ok"]);
  expect(await mutate(editor, "propose", slug, 3, { kind: "archive", reference: archive, spoiler: false })).toBe("ok");
  expect(await readFandom(pool, slug)).toMatchObject({ resources: [], archive: [] });
  expect((await loadPublicGraph(pool, [{ kind: "fandom", slug }])).edges).toEqual([]);
  const { links } = (await fandomStaff(pool, owner.session, slug, null, false))!;
  const resource = links.find(({ kind }) => kind === "resource")!;
  const archived = links.find(({ kind }) => kind === "archive")!;
  expect(await mutate(scoped, "approve", slug, 3, resource)).toBe("conflict");
  expect(await mutate(other, "approve", slug, 3, resource)).toBe("denied");
  expect(await mutate(editor, "approve", slug, 3, resource)).toBe("ok");
  expect(await mutate(scoped, "approve", slug, 3, archived)).toBe("ok");
  expect(await readFandom(pool, slug)).toMatchObject({ resources: [{ slug: "mdn-web-docs", spoiler: true }], archive: [{ slug: archive, spoiler: false }] });
  const graph = await loadPublicGraph(pool, [{ kind: "fandom", slug }]);
  expect(graph.nodes.map(({ slug }) => slug)).toEqual([archive, slug]);
  expect(graph.edges).toEqual([{ source: `fandom:${slug}`, target: `archive:${archive}`, relation: "fandom-link" }]);
  expect((await loadPublicGraph(pool, [{ kind: "archive", slug: archive }])).edges).toEqual(graph.edges);
  expect((await loadFandomFeed(pool, slug, "resources")).rows).toEqual([{ id: resource.token, group: "resource", spoiler: true, card: null }]);
  expect(await revealFandomCard(pool, slug, resource.token)).toMatchObject({ slug: "mdn-web-docs", kind: "resource" });
  expect(await revealFandomCard(pool, "owner-draft", resource.token)).toBeNull();
  expect((await loadFandomFeed(pool, slug, "archive")).rows).toMatchObject([{ card: { slug: archive, kind: "trend" } }]);
  expect(await fandomsForRecord(pool, "archive", archive)).toEqual([{ slug, title: draft.title }]);
  expect(await mutate(scoped, "remove", slug, 3, resource)).toBe("ok");
  expect(await readPublicResource(db, "mdn-web-docs")).toBeTruthy();
  expect(await mutate(editor, "propose", slug, 3, payload)).toBe("ok");
  expect(await mutate(owner, "approve", slug, 3, resource)).toBe("conflict");
  const fresh = (await fandomStaff(pool, owner.session, slug, null, false))!.links.find(({ kind }) => kind === "resource")!;
  expect(await mutate(owner, "approve", slug, 3, fresh)).toBe("ok");
  await ddl.query("UPDATE public.resource SET state='unpublished' WHERE slug='mdn-web-docs'");
  expect((await readFandom(pool, slug))?.resources).toEqual([]);
  expect(await revealFandomCard(pool, slug, fresh.token)).toBeNull();
  await ddl.query("UPDATE public.resource SET state='published' WHERE slug='mdn-web-docs'");
  expect(await command(decide, [owner.session, archive, "hide"])).toBe("ok");
  expect((await readFandom(pool, slug))?.archive).toEqual([]);
  expect(await readArchive(pool, archive)).toBeNull();
  expect(await loadPublicGraph(pool, [{ kind: "archive", slug: archive }, { kind: "fandom", slug }])).toEqual({ nodes: [], edges: [] });
  expect(await mutate(owner, "revoke", slug, 3, { handle: scoped.handle })).toBe("ok");
  expect(await mutate(scoped, "remove", slug, 3, fresh)).toBe("denied");
});

test("follows are owner scoped, exportable and erased on account deletion; withdrawal redacts the private list", async () => {
  const slug = "science-fiction";
  const { id } = (await readFandom(pool, slug))!;
  const draftId = (await ddl.query<{ id: string }>("SELECT id FROM netlore_fandom.community WHERE slug='owner-draft'")).rows[0].id;
  expect(await changeFandomFollow(db, scoped.id, draftId, true)).toBe(false);
  expect(await changeFandomFollow(db, scoped.id, id, true)).toBe(true);
  expect(await changeFandomFollow(db, scoped.id, id, true)).toBe(true);
  expect(await readFandomFollows(db, other.id)).toEqual({ rows: [], next: null });
  expect(await loadFollowedCards(db, other.id)).toEqual({ rows: [], next: null });
  expect((await pool.query("SELECT * FROM public.fandom_follow")).rows).toEqual([]);
  await withOwner(db, other.id, async (tx) => {
    expect((await tx.deleteFrom("fandom_follow").where("user_id", "=", scoped.id).executeTakeFirst()).numDeletedRows).toBe(BigInt(0));
  });
  await verify(scoped);
  expect(await changeRecommendationPreference(db, scoped.id, { intent: "enable" })).toBe(true);
  const archive = await handleAccountArchive(new Request(origin + "/account/data/export", {
    method: "POST", headers: { origin, cookie: scoped.cookie },
  }), { db, pool, auth, origin, rateSecret: secret, registrationOpen: true, verificationEnabled: false, recoveryEnabled: false });
  expect(archive.status).toBe(200);
  expect(await archive.json()).toMatchObject({ fandomFollows: [{ communityId: id, slug }], recommendations: { personalized: true, dismissed: [] } });
  expect(await changeFandomFollow(db, other.id, id, true)).toBe(true);
  expect(await command("SELECT public.delete_own_account($1) AS value", [scoped.session])).toBe("ok");
  expect(await withOwner(db, scoped.id, async (tx) => (await sql`SELECT owner_id FROM public.recommendation_preference`.execute(tx)).rows)).toEqual([]);
  expect((await readFandomFollows(db, scoped.id)).rows).toEqual([]);
  expect((await readFandomFollows(db, other.id)).rows).toMatchObject([{ communityId: id, slug }]);
  expect(await mutate(owner, "withdraw", slug, 3)).toBe("ok");
  expect(await readFandom(pool, slug)).toBeNull();
  expect(await fandomPaths(pool)).toEqual([]);
  await expect(metadata(slug)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  expect((await sitemap()).map(({ url }) => url)).not.toContain(origin + "/fandoms/" + slug);
  expect(await fandomsForRecord(pool, "resource", "mdn-web-docs")).toEqual([]);
  expect(await readPublicResource(db, "mdn-web-docs")).toBeTruthy();
  expect((await readFandomFollows(db, other.id)).rows).toMatchObject([{ communityId: id, slug: null, title: null }]);
  expect((await loadFollowedCards(db, other.id)).rows).toEqual([{ communityId: id, entry: null }]);
  expect(await changeFandomFollow(db, other.id, id, false)).toBe(true);
  expect((await readFandomFollows(db, other.id)).rows).toEqual([]);
});

test("creator records enforce independent publication, account uniqueness, and published associations", async () => {
  const creator = "fixture-illustrator";
  const payload = { title: "Fixture illustrator", summary: "Cover art", description: "Editorial description", aliases: ["Cover studio"],
    classifications: ["artist"], tags: ["illustration"],
    accounts: [{ platform:"github",url:"https://github.com/fixture-illustrator",handle:"fixture-illustrator",primary:true,observed:null }],
    evidence: [{ url:"https://www.iana.org/domains", note:"Fixture evidence" }],
    links: [{ kind:"resource",slug:"mdn-web-docs" }] };
  expect(await changeCreator(pool,other.session,"create",creator,null,payload)).toBe("denied");
  expect(await changeCreator(pool,editor.session,"create","forged-link",null,{ ...payload,links:[{kind:"fandom",slug:"owner-draft"}] })).toBe("invalid");
  expect(await changeCreator(pool,owner.session,"create",creator,null,payload)).toBe("ok");
  expect(await creatorStaff(pool,other.session,creator)).toBeNull();
  expect(await creatorStaff(pool,editor.session,creator)).toMatchObject({ state:"draft" });
  expect(await readCreator(pool,creator)).toBeNull();
  expect(await changeCreator(pool,owner.session,"publish",creator,1,{})).toBe("self_review");
  expect(await changeCreator(pool,editor.session,"publish",creator,1,{})).toBe("denied");
  expect(await changeCreator(pool,editor.session,"create","duplicate-account",null,payload)).toBe("duplicate");
  expect(await changeCreator(pool,editor.session,"edit",creator,1,payload)).toBe("ok");
  await freshness(owner,true);
  expect(await changeCreator(pool,owner.session,"publish",creator,1,{})).toBe("conflict");
  expect(await changeCreator(pool,owner.session,"publish",creator,2,{})).toBe("ok");
  await freshness(owner);
  expect((await listCreators(pool,{query:"cover studio",platform:"github",classification:"artist",tag:"illustration"})).rows).toMatchObject([{ slug:creator }]);
  expect(await creatorPaths(pool)).toEqual(["/creators/"+creator]);
  expect((await readCreator(pool,creator))?.links).toMatchObject([{ slug:"mdn-web-docs",kind:"resource" }]);
  await ddl.query("UPDATE public.resource SET state='unpublished' WHERE slug='mdn-web-docs'");
  expect((await readCreator(pool,creator))?.links).toEqual([]);
  await ddl.query("UPDATE public.resource SET state='published' WHERE slug='mdn-web-docs'");
  expect(await changeCreator(pool,owner.session,"withdraw",creator,2,{})).toBe("ok");
  expect(await creatorPaths(pool)).toEqual([]);
  expect(await readPublicResource(db,"mdn-web-docs")).toBeTruthy();
  expect((await ddl.query("SELECT value FROM public.audit_event WHERE target_type='creator' AND target_id=$1 ORDER BY id",[creator])).rows.map(({value})=>value))
    .toEqual(["create","edit","publish","withdraw"]);
});

test("Mutuals protects contacts, private search, references, and account lifecycle", async () => {
  const [person, stranger] = await Promise.all([account("mutual-fixture-owner"), account("mutual-fixture-stranger")]);
  await Promise.all([verify(person), freshness(owner), freshness(editor)]);
  const personal = new FormData();
  personal.set("nickname", "銀さん");
  personal.set("display_name", "坂田銀時");
  personal.set("notes", "Private recognition 作画");
  personal.set("followed_on", "2020");
  personal.set("mutual_since", "2021-02");
  personal.set("favorite", "on");
  const details = readMutualDetails(personal).data!;
  const fandom = "mutual-fixture-fandom";
  expect(await mutate(editor, "create", fandom, null, { ...draft, title: "Mutual fixture fandom", aliases: [] })).toBe("ok");
  expect(await createMutual(db, person.id, details, undefined, fandom)).toBeNull();
  expect(await mutate(owner, "publish", fandom, 1)).toBe("ok");
  const creator = "mutual-fixture-creator";
  const profile = { title: "Mutual fixture creator", summary: "Editorial", description: "Source-backed creator fixture",
    aliases: [], classifications: ["creator"], tags: [],
    accounts: [{ platform: "website", url: "https://example.net/mutual-fixture", handle: "example", primary: true, observed: null }],
    evidence: [{ url: "https://example.net/", note: "Fixture source" }], links: [] };
  expect(await changeCreator(pool, editor.session, "create", creator, null, profile)).toBe("ok");
  const id = (await createMutual(db, person.id, details, parseMutualAccount("@shared", "x")!, fandom))!;
  expect(id).toBeTruthy();
  await expect(attachMutual(db, person.id, id, { kind: "creator", slug: creator })).rejects.toMatchObject({ code: "23514" });
  expect(await changeCreator(pool, owner.session, "publish", creator, 1, {})).toBe("ok");
  expect(await attachMutual(db, person.id, id, { kind: "creator", slug: creator })).toBe(true);
  expect(await setMutualAccount(db, person.id, id, parseMutualAccount("@shared", "instagram")!, true)).toBe(true);
  expect(await attachMutual(db, person.id, id, { kind: "tag", name: "エンタメ" })).toBe(true);
  expect(await addCircle(db, person.id, "仲間")).toBe(true);
  expect(await addCircle(db, person.id, "Artists")).toBe(true);
  expect(await addCircle(db, stranger.id, "Foreign circle")).toBe(true);
  const circles = await readCircles(db, person.id);
  for (const circle of circles) expect(await attachMutual(db, person.id, id, { kind: "circle", id: circle.id })).toBe(true);
  await expect(attachMutual(db, person.id, id, { kind: "circle", id: (await readCircles(db, stranger.id))[0].id }))
    .rejects.toMatchObject({ code: "23503" });
  const own = await saveBookmark(db, person.id, { ...normalizePrivateUrl("https://example.org/private-owner")!, title: "Private bookmark", note: null });
  const foreign = await saveBookmark(db, stranger.id, { ...normalizePrivateUrl("https://example.org/private-stranger")!, title: "Other bookmark", note: null });
  if (own.outcome !== "saved" || foreign.outcome !== "saved") throw new Error("Bookmark fixtures were not saved.");
  expect(await attachMutual(db, person.id, id, { kind: "bookmark", id: own.revision.id })).toBe(true);
  await expect(attachMutual(db, person.id, id, { kind: "bookmark", id: foreign.revision.id })).rejects.toMatchObject({ code: "23503" });

  const result = (await readMutual(db, person.id, id))!;
  expect(result.contact).toMatchObject({ nickname: "銀さん", display_name: "坂田銀時", notes: "Private recognition 作画", followed_on: "2020", mutual_since: "2021-02" });
  expect(result.accounts.map(({ platform, is_primary }) => [platform, is_primary])).toEqual([["instagram", true], ["x", false]]);
  expect(result.circles).toHaveLength(2);
  expect(result.creator?.slug).toBe(creator);
  expect(result.fandoms[0].slug).toBe(fandom);
  expect((await listMutuals(db, person.id, { query: "作画", circle: circles[0].id, fandom, platform: "x", favorite: true })).entries.map((r) => r.id)).toEqual([id]);
  expect((await listMutuals(db, stranger.id, { query: "作画" })).entries).toEqual([]);
  expect((await mutualOptions(db, stranger.id, "Private bookmark")).bookmarks).toEqual([]);
  expect(await readMutual(db, stranger.id, id)).toBeNull();
  expect(await editMutual(db, stranger.id, id, result.contact.version, details)).toBe(false);
  expect(await deleteMutual(db, stranger.id, id)).toBe(false);
  expect(await attachMutual(db, stranger.id, id, { kind: "tag", name: "Forged" })).toBe(false);
  expect((await pool.query("SELECT id FROM public.mutual_contact")).rows).toEqual([]);
  expect(await editMutual(db, person.id, id, result.contact.version, { ...details, notes: "Updated note" })).toBe(true);
  expect(await editMutual(db, person.id, id, result.contact.version, details)).toBe(false);
  expect(await readMutualHistory(db, person.id, id)).toEqual([]);
  expect(await setMutualAccount(db, person.id, id, parseMutualAccount("@changed", "x")!, false, result.accounts[1].id)).toBe(true);
  const history = await readMutualHistory(db, person.id, id);
  expect(history).toMatchObject([{ handle: "@shared", account_id: result.accounts[1].id, changed_fields: ["handle"], observed_on: null }]);
  expect(await readMutualHistory(db, stranger.id, id)).toEqual([]);
  const observation = new FormData();
  observation.set("handle", "銀時");
  observation.set("observed_on", "2018-06");
  observation.set("bookmark_id", own.revision.id);
  const parsed = readObservation(observation).data!;
  expect(await saveObservation(db, stranger.id, id, parsed, history[0].id)).toBe(false);
  expect(await saveObservation(db, person.id, id, parsed, history[0].id)).toBe(true);
  expect((await listMutuals(db, person.id, { query: "銀時" })).entries).toMatchObject([{ id }]);
  expect((await searchPersonal(db, person.id,{ q:"銀時",scope:"mutuals",collection:"",circle:"" })).mutuals).toMatchObject([{ id }]);
  expect((await searchPersonal(db, stranger.id,{ q:"銀時",scope:"mutuals",collection:"",circle:"" })).mutuals.map((row) => row.id)).not.toContain(id);
  expect(await deleteObservation(db, stranger.id, id, history[0].id)).toBe(false);
  expect(await deleteObservation(db, person.id, id, history[0].id)).toBe(true);
  expect(await saveObservation(db, person.id, id, parsed)).toBe(true);
  expect(await saveReminder(db, stranger.id, id, "Private reminder", new Date(0))).toBe(false);
  expect(await saveReminder(db, person.id, id, "Private reminder", new Date(0))).toBe(true);
  expect(await readDueReminders(db, stranger.id)).toEqual([]);
  const [due] = await readDueReminders(db, person.id);
  expect(due).toMatchObject({ contact_id: id, title: "Private reminder" });
  expect(await setContactArchived(db, person.id, id, true)).toBe(true);
  expect(await readDueReminders(db, person.id)).toEqual([]);
  expect((await listMutuals(db,person.id,{ query: "", archived: true })).entries).toMatchObject([{ id }]);
  expect(await setContactArchived(db, person.id, id, false)).toBe(true);
  expect(await changeReminder(db,stranger.id,id,due.id,"dismissed")).toBe(false);
  expect(await changeReminder(db,person.id,id,due.id,"completed")).toBe(true);
  expect(await readDueReminders(db, person.id)).toEqual([]);
  const orbit = await readOrbit(db,person.id,id);
  expect(orbit.nodes.map(({kind})=>kind)).toEqual(expect.arrayContaining(["owner","contact","account","bookmark","fandom","creator","memory"]));
  expect((await readOrbit(db,stranger.id,id)).nodes).toEqual([{ id:"owner",kind:"owner",label:"You" }]);

  expect(await detachMutual(db, person.id, id, "circle", circles[0].id)).toBe(true);
  expect((await readMutual(db, person.id, id))?.circles).toHaveLength(1);
  expect(await deleteCircle(db, person.id, circles[1].id)).toBe(true);
  expect((await readMutual(db, person.id, id))?.circles).toEqual([]);
  expect(await mutate(owner, "withdraw", fandom, 1)).toBe("ok");
  expect(await changeCreator(pool, owner.session, "withdraw", creator, 1, {})).toBe("ok");
  expect((await readMutual(db, person.id, id))?.fandoms[0].slug).toBeNull();
  expect((await readMutual(db, person.id, id))?.creator).toBeUndefined();
  expect(await readFandom(pool, fandom)).toBeNull();
  expect(await readCreator(pool, creator)).toBeNull();

  const exported = await handleAccountArchive(new Request(origin + "/account/data/export", { method: "POST",
    headers: { origin, cookie: person.cookie } }), { pool, db, auth, origin, registrationOpen: true, rateSecret: secret,
    verificationEnabled: false, recoveryEnabled: false });
  expect(exported.headers.get("cache-control")).toBe("private, no-store");
  const exportBody = await exported.json();
  expect(exportBody).toMatchObject({ mutuals: { contacts: [{ id, notes: "Updated note" }],
    accounts: expect.arrayContaining([expect.objectContaining({ platform: "x" })]),
    tags: [{ name: "エンタメ" }], bookmarks: [{ bookmark_id: own.revision.id }],
    observations: [{ handle:"銀時" }], reminders: [{ title:"Private reminder",state:"completed" }] } });
  expect((await readOrbit(db,person.id,id)).nodes.some(({kind})=>kind==="fandom"||kind==="creator")).toBe(false);
  const portable = parseMutualTransfer(JSON.stringify({ schemaVersion:1, ...exportBody.mutuals }));
  expect(await importMutualTransfer(db,person.id,portable,false)).toMatchObject({ newContacts:0, existingContacts:1 });
  expect(await importMutualTransfer(db,stranger.id,portable,false)).toMatchObject({ newContacts:1, existingContacts:0 });
  expect((await listMutuals(db,stranger.id,{query:"銀さん"})).entries).toEqual([]);
  expect(await importMutualTransfer(db,stranger.id,portable,true)).toMatchObject({ newContacts:1, omittedReferences:4 });
  expect(await importMutualTransfer(db,stranger.id,portable,true)).toMatchObject({ newContacts:0, existingContacts:1 });
  expect(await deleteMutual(db, person.id, id)).toBe(true);
  expect(await readMutual(db, person.id, id)).toBeNull();
  expect((await mutualOptions(db, person.id, "Private bookmark")).bookmarks.map((row) => row.id)).toEqual([own.revision.id]);
  const toErase = await createMutual(db, person.id, details);
  expect(toErase).toBeTruthy();
  expect(await command("SELECT public.delete_own_account($1) AS value", [person.session])).toBe("ok");
  const leftovers = await withOwner(db, person.id, (tx) => tx.selectFrom("mutual_contact").select("id").execute());
  expect(leftovers).toEqual([]);
  expect((await readCircles(db, stranger.id)).map((row) => row.name)).toEqual(["Artists", "Foreign circle"]);
});


test("starter packs publish ordered public records with independent live-role review", async () => {
  const slug = "fiction-starter-pack";
  const fandom = "pack-fiction";
  const creator = "pack-illustrator";
  const archive = "pack-fiction-timeline";
  expect(await mutate(editor,"create","pack-fandom-draft",null,{ ...draft, aliases: [] })).toBe("ok");
  expect(await mutate(editor,"create",fandom,null,{ ...draft, aliases: [] })).toBe("ok");
  expect(await mutate(owner,"publish",fandom,1)).toBe("ok");
  expect(await changeCreator(pool,editor.session,"create",creator,null,{
    title: "Pack illustrator", summary: "Cover art", description: "Published profile", aliases: [],
    classifications: ["artist"], tags: [],
    accounts: [{ platform: "github", handle: creator, url: "https://github.com/"+creator, primary: true, observed: null }],
    evidence: [{ url: "https://www.iana.org/domains", note: "Fixture evidence" }], links: [],
  })).toBe("ok");
  expect(await changeCreator(pool,owner.session,"publish",creator,1,{})).toBe("ok");
  const archiveDecision = "SELECT public.decide_archive($1,$2,1,$3) AS value";
  expect(await command("SELECT public.propose_archive($1,$2,'trend',true,NULL,$3,$4) AS value",
    [editor.session,archive,randomUUID(),{ title: "Pack fiction timeline", summary: "Editorial context",
      sources: [], events: [], origin: { status: "unknown", justification: "", source: null } }])).toBe("saved");
  expect(await command(archiveDecision,[owner.session,archive,"publish"])).toBe("ok");

  const items = [{ kind: "archive",slug: archive },{ kind: "creator",slug: creator },
    { kind: "resource",slug: "mdn-web-docs" },{ kind: "fandom",slug: fandom }];
  const payload = { title: "Café fiction", description: "An editorial guide", banner: "atlas", fandom, tags: ["literature"], items };
  const change = (actor: Actor, operation: string, head: number | null, data: object = {}) =>
    mutatePack(pool,actor.session,operation,slug,head,data);
  expect(await change(other,"create",null,payload)).toBe("denied");
  await expect(pool.query("SELECT * FROM netlore_pack.revision")).rejects.toMatchObject({ code: "42501" });
  for (const bad of [{ ...payload,items: [{ kind: "mutual",slug: "private-note" }] },
    { ...payload,items: [{ kind: "fandom",slug: "pack-fandom-draft" }] },{ ...payload,tags: ["forged"] }]) {
    expect(await change(editor,"create",null,bad)).toBe("invalid");
  }
  expect(await change(owner,"create",null,payload)).toBe("ok");
  expect(await readPack(pool,slug)).toBeNull();
  expect(await loadPublicGraph(pool, [{ kind: "pack", slug }])).toEqual({ nodes: [], edges: [] });
  expect(await readPublishedShare(pool,{ kind:"pack",key:slug })).toBeNull();
  expect(await publicRecommendations(db, { kind: "pack", slug })).toEqual([]);
  expect(await packTags(pool)).toEqual([]);
  expect(await staffPacks(pool,other.session,slug)).toBeNull();
  expect(await staffPacks<StaffPack>(pool,editor.session,slug)).toMatchObject({ head: 1, state: "draft", items });
  expect(await change(owner,"publish",1)).toBe("self_review");
  expect(await change(editor,"publish",1)).toBe("denied");
  expect(await change(editor,"edit",1,{ ...payload,items: [...items,items[0]] })).toBe("duplicate");
  const reversed = [...items].reverse();
  expect((await Promise.all([change(editor,"edit",1,{ ...payload,items: reversed }),
    change(editor,"edit",1,{ ...payload,items: reversed })])).sort()).toEqual(["conflict","ok"]);
  expect(await change(owner,"publish",1)).toBe("conflict");
  expect(await change(owner,"publish",2)).toBe("ok");
  expect(await readPack(pool,slug)).toMatchObject({ items: reversed });
  expect((await readPack(pool,slug))?.items.find((item) => item.kind==="creator")?.account?.handle).toBe(creator);
  expect((await listPacks(pool,{ query: "café",tag: "literature", fandom, kind: "creator" })).rows.map((row) => row.slug)).toEqual([slug]);
  expect(await packPaths(pool)).toContain("/starter-packs/"+slug);
  expect((await relatedCommunity(pool,"creator",creator)).packs).toMatchObject([{ slug }]);
  expect((await relatedCommunity(pool,"resource","mdn-web-docs")).packs).toMatchObject([{ slug }]);
  expect((await searchPublic(pool,{ q:"Café fiction",page:1,kind:"pack",tag:"literature" })).rows[0]).toMatchObject({ slug, score:100 });
  expect((await searchPublic(pool,{ q:"fiction",page:1 })).rows.map((row) => row.kind)).toEqual(expect.arrayContaining(["fandom","archive","pack"]));
  expect((await searchPublic(pool,{ q:creator,page:1,kind:"creator",platform:"github" })).rows[0]).toMatchObject({ slug:creator, score:90 });
  const cluster = await loadPublicGraph(pool, [{ kind: "pack", slug }, { kind: "fandom", slug: fandom }]);
  const shareRecords = await Promise.all(cluster.nodes.map(({ kind,slug }) => readPublishedShare(pool,{ kind,key:slug })));
  expect(shareRecords.map((record)=>record?.kind)).toEqual(["archive","creator","fandom","pack","resource"]);
  expect(shareRecords.every((record)=>record && Object.keys(record).sort().join() === "category,description,key,kind,title")).toBe(true);
  expect(cluster.nodes.map(({ kind }) => kind)).toEqual(["archive", "creator", "fandom", "pack", "resource"]);
  expect(cluster.edges.filter(({ relation }) => relation === "pack-item")).toHaveLength(4);
  expect(cluster.edges).toContainEqual({ source: `pack:${slug}`, target: `fandom:${fandom}`, relation: "pack-fandom" });
  expect(cluster.nodes.every((node) => Object.keys(node).sort().join() === "description,kind,slug,title")).toBe(true);
  const related = await publicRecommendations(db, { kind: "pack", slug });
  expect(related.map((row) => row.kind)).toEqual(expect.arrayContaining(["archive", "creator", "fandom", "resource"]));
  expect(related.find((row) => row.slug === archive)?.reason).toBe("Related to Café fiction");
  const anonymous = await publicRecommendations(db);
  expect(anonymous.every((row) => row.reason === "Published discovery")).toBe(true);
  const person = await account("recommendation-reader");
  const saved = await saveBookmark(db, person.id, { ...normalizePrivateUrl("https://example.org/private-recommendation")!, title: "Private title", note: "Private note" });
  expect(saved.outcome).toBe("saved");
  if (saved.outcome !== "saved") throw new Error("Fixture bookmark missing");
  await withOwner(db, person.id, async (tx) => {
    const { id } = await tx.insertInto("personal_tag").values({ owner_id: person.id, name: "Literature", normalized_name: "literature" })
      .returning("id").executeTakeFirstOrThrow();
    await tx.insertInto("bookmark_tag").values({ owner_id: person.id, bookmark_id: saved.revision.id, tag_id: id }).execute();
  });
  expect(await ownerRecommendations(db, person.id)).toEqual({ preference: { personalized: false, dismissed: [] }, records: anonymous });
  expect(await changeRecommendationPreference(db, person.id, { intent: "enable" })).toBe(true);
  expect((await ownerRecommendations(db, person.id)).records.some((row) => row.reason === "Based on your interests")).toBe(true);
  const ownFandom = await readFandom(pool, fandom);
  expect(await changeFandomFollow(db, person.id, ownFandom!.id, true)).toBe(true);
  await saveBookmark(db, person.id, { ...normalizePrivateUrl("https://developer.mozilla.org/en-US/#Read")!, title: null, note: null });
  const forYou = (await ownerRecommendations(db, person.id)).records;
  expect(forYou).toContainEqual(expect.objectContaining({ slug, reason: "Related to Science fiction" }));
  expect(forYou.some((row) => row.slug === "mdn-web-docs")).toBe(false);
  expect(JSON.stringify(forYou)).not.toMatch(/private-recommendation|Private title|Private note/);
  expect(await changeRecommendationPreference(db, person.id, { intent: "dismiss", record: { kind: "pack", slug } })).toBe(true);
  expect((await ownerRecommendations(db, person.id)).records.some((row) => row.slug === slug)).toBe(false);
  expect((await ownerRecommendations(db, other.id)).preference).toEqual({ personalized: false, dismissed: [] });
  expect((await pool.query("SELECT * FROM public.recommendation_preference")).rows).toEqual([]);
  await withOwner(db, other.id, async (tx) => {
    expect((await sql`UPDATE public.recommendation_preference SET personalized=false WHERE owner_id=${person.id}`.execute(tx)).numAffectedRows).toBe(BigInt(0));
  });
  expect(await changeRecommendationPreference(db, person.id, { intent: "reset" })).toBe(true);
  expect(await changeRecommendationPreference(db, person.id, { intent: "disable" })).toBe(true);
  expect(await ownerRecommendations(db, person.id)).toEqual({ preference: { personalized: false, dismissed: [] }, records: anonymous });
  const overview = await loadPublicGraph(pool, []);
  expect(overview.nodes.length).toBeLessThanOrEqual(20);
  expect(overview.edges.every(({ source, target }) => [source, target].every((id) => overview.nodes.some((node) => id === `${node.kind}:${node.slug}`)))).toBe(true);
  expect(await changeCreator(pool,owner.session,"withdraw",creator,1,{})).toBe("ok");
  const updatedCluster = await loadPublicGraph(pool, [{ kind: "pack", slug }]);
  expect(updatedCluster.nodes.some((node) => node.slug === creator)).toBe(false);
  expect(await readPublishedShare(pool,{kind:"creator",key:creator})).toBeNull();
  expect(updatedCluster.edges.some((edge) => edge.target === `creator:${creator}`)).toBe(false);
  expect((await publicRecommendations(db, { kind: "pack", slug })).some((row) => row.slug === creator)).toBe(false);
  expect((await readPack(pool,slug))?.items.some((item) => item.kind==="creator")).toBe(false);
  expect((await listPacks(pool,{ kind: "creator" })).rows).toEqual([]);
  expect((await relatedCommunity(pool,"creator",creator)).packs).toEqual([]);
  expect((await searchPublic(pool,{ q:creator,page:1,kind:"creator" })).rows).toEqual([]);

  expect(await change(editor,"edit",2,{ ...payload,items: items.filter((item) => item.kind!=="creator") })).toBe("ok");
  expect(await command(archiveDecision,[owner.session,archive,"hide"])).toBe("ok");
  expect(await change(owner,"publish",3)).toBe("invalid");
  expect(await mutate(owner,"withdraw",fandom,1)).toBe("ok");
  expect(await readPack(pool,slug)).toBeNull();
  expect(await loadPublicGraph(pool, [{ kind: "pack", slug }])).toEqual({ nodes: [], edges: [] });
  expect(await packPaths(pool)).not.toContain("/starter-packs/"+slug);
  expect((await searchPublic(pool,{ q:"café",page:1,kind:"pack" })).rows).toEqual([]);
  expect(await change(owner,"withdraw",3,{ current: 1 })).toBe("conflict");
  expect(await change(owner,"withdraw",3,{ current: 2 })).toBe("ok");
  expect((await ddl.query("SELECT value FROM audit_event WHERE target_type='starter_pack' AND target_id=$1 ORDER BY occurred_at", [slug])).rows
    .map(({ value }) => value)).toEqual(["create","edit","publish","edit","withdraw"]);
});

test("community reports enforce live scope, assignments, duplicate windows and independent withdrawal appeals", async () => {
  const [reviewer, unassigned, reporter, admin] = await Promise.all([
    account("case-reviewer"),account("case-unassigned"),account("case-reporter"),account("case-admin"),
  ]);
  await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES($1,'admin')",[admin.id]);
  const first = "moderated-fiction";
  const second = "moderated-documentary";
  for (const slug of [first,second]) {
    expect(await mutate(editor,"create",slug,null,{ ...draft, title: slug, aliases: [] })).toBe("ok");
    expect(await mutate(owner,"publish",slug,1)).toBe("ok");
  }
  expect(await mutate(owner,"assign",first,1,{ handle: reviewer.handle })).toBe("ok");
  const resource = "mdn-web-docs";
  expect(await mutate(editor,"propose",first,1,{ kind: "resource",reference: resource,spoiler: false })).toBe("ok");
  const { links } = (await fandomStaff(pool,owner.session,first,null,false))!;
  expect(await mutate(owner,"approve",first,1,links[0])).toBe("ok");
  expect((await reportOptions(pool,"resource",resource))?.contexts).toContainEqual({ fandom: first,title: first });
  const submit = (actor: Actor, kind: string, slug: string, context: string | null = null, evidence: string | null = null) =>
    command("SELECT public.submit_community_report($1,$2,$3,$4,'incorrect_claim',$5,$6) AS value",
      [actor.session,kind,slug,context,"private-reporter-note",evidence]);
  const act = (actor: Actor, id: string, version: number, action: string, assignee?: string) =>
    command("SELECT public.decide_community_report($1,$2,$3,$4,$5,'Verified review decision') AS value",
      [actor.session,id,version,action,assignee ?? null]);
  expect(await submit(reporter,"mutual",first)).toBe("not_found");
  expect(await submit(reporter,"resource",resource,second)).toBe("invalid");
  expect(await submit(reporter,"fandom",first,null,"https://foo.local/")).toBe("invalid");
  expect((await Promise.all([submit(reporter,"fandom",first,null,"https://mozilla.org/evidence"),
    submit(reporter,"fandom",first,null,"https://mozilla.org/evidence")])).sort()).toEqual(["duplicate","ok"]);
  expect(await submit(reporter,"fandom",second)).toBe("ok");
  expect(await submit(reporter,"resource",resource,first)).toBe("ok");
  expect(await submit(reporter,"resource",resource)).toBe("ok");
  expect(await submit(reporter,"fandom",second)).toBe("rate_limited");
  await expect(pool.query("SELECT details FROM resource_report")).rejects.toMatchObject({ code: "42501" });
  expect(await readCommunityQueue(pool,unassigned.session,true,{})).toBeNull();
  expect(await readCommunityQueue(pool,reviewer.session,false,{})).toBeNull();
  const visible = (await readCommunityQueue(pool,reviewer.session,true,{}))!;
  expect(visible.map(({ slug }) => slug).sort()).toEqual([resource,first].sort());
  expect(await readCommunityQueue(pool,reviewer.session,true,{ fandom:second })).toEqual([]);
  const caseOne = visible.find(({ slug }) => slug===first)!;
  const caseTwo = (await readCommunityQueue(pool,owner.session,false,{ fandom:second }))![0];
  expect(await readCommunityQueue(pool,reviewer.session,true,{ after: caseTwo.id })).toEqual([]);
  expect(await act(reviewer,caseTwo.id,1,"claim")).toBe("denied");
  expect(await act(owner,caseTwo.id,1,"assign",reviewer.handle)).toBe("invalid");
  expect(await act(owner,caseOne.id,1,"assign",reviewer.handle)).toBe("ok");
  expect(await act(reviewer,caseOne.id,1,"correction")).toBe("conflict");
  expect(await act(reviewer,caseOne.id,2,"withdraw")).toBe("denied");
  expect(await act(reviewer,caseOne.id,2,"correction")).toBe("ok");
  expect(await readCommunityQueue(pool,reviewer.session,true,{ state:"correction",assignment:"mine" })).toMatchObject([
    { id:caseOne.id, history:[{ action:"assign" },{ action:"correction" }] },
  ]);
  expect(await readOwnReports(pool,editor.session)).toMatchObject([{ id:caseOne.id, details:null, correction:"Verified review decision" }]);
  expect(await mutate(owner,"revoke",first,1,{ handle: reviewer.handle })).toBe("ok");
  expect(await readCommunityQueue(pool,reviewer.session,true,{})).toBeNull();
  expect(await act(reviewer,caseOne.id,3,"resolved")).toBe("denied");
  expect(await act(owner,caseOne.id,3,"withdraw")).toBe("ok");
  expect(await readFandom(pool,first)).toBeNull();
  expect(await readOwnReports(pool,editor.session)).toMatchObject([{ id:caseOne.id,details:null,canAppeal:true }]);
  const appeal = (actor: Actor) => command("SELECT public.appeal_community_report($1,$2,'Restore the published revision') AS value",
    [actor.session,caseOne.id]);
  expect(await appeal(reporter)).toBe("denied");
  expect(await appeal(editor)).toBe("ok");
  expect(await appeal(editor)).toBe("duplicate");
  const appealRow = (await readCommunityQueue(pool,owner.session,false,{ kind:"fandom",state:"open" }))!.find((r) => r.previous===caseOne.id)!;
  expect(await act(owner,appealRow.id,1,"restore")).toBe("self_review");
  expect(await act(admin,appealRow.id,1,"restore")).toBe("ok");
  expect(await readFandom(pool,first)).toMatchObject({ revision:1 });
  expect((await readOwnReports(pool,editor.session))?.some((r) => r.appeal && r.state==="resolved")).toBe(true);
});

test("Creator, Starter Pack and Archive reports withdraw only the reported revision", async () => {
  const reporter = await account("cross-catalog-reporter");
  const creator = "reported-creator";
  const pack = "reported-pack";
  const archive = "reported-archive";
  const creatorDraft = { title: "Reported creator", summary: "An editorial profile", description: "Published profile",
    aliases: [], classifications: ["artist"], tags: [], links: [],
    accounts: [{ platform:"github",url:"https://github.com/reported-creator",handle:"reported-creator",primary:true,observed:null }],
    evidence: [{ url:"https://www.iana.org/domains",note:"Fixture evidence" }] };
  expect(await changeCreator(pool,editor.session,"create",creator,null,creatorDraft)).toBe("ok");
  expect(await changeCreator(pool,owner.session,"publish",creator,1,{})).toBe("ok");
  expect(await mutatePack(pool,editor.session,"create",pack,null,{ title:"Reported pack", description:"Editorial guide",
    banner:"atlas",tags:[],items:[{kind:"resource",slug:"mdn-web-docs"}] })).toBe("ok");
  expect(await mutatePack(pool,owner.session,"publish",pack,1,{})).toBe("ok");
  expect(await command("SELECT public.propose_archive($1,$2,'trend',true,NULL,$3,$4) AS value",
    [editor.session,archive,randomUUID(),{ title:"Reported archive", summary:"Editorial context", sources:[],events:[],
      origin:{status:"unknown",justification:"",source:null} }])).toBe("saved");
  expect(await command("SELECT public.decide_archive($1,$2,1,'publish') AS value",[owner.session,archive])).toBe("ok");
  for (const [kind,slug] of [["creator",creator],["pack",pack],["archive",archive]]) {
    expect(await command("SELECT public.submit_community_report($1,$2,$3,NULL,'incorrect_claim','Revision-specific concern',NULL) AS value",
      [reporter.session,kind,slug])).toBe("ok");
  }
  expect(await changeCreator(pool,editor.session,"edit",creator,1,{ ...creatorDraft, title:"Updated creator" })).toBe("ok");
  expect(await changeCreator(pool,owner.session,"publish",creator,2,{})).toBe("ok");
  const report = async (kind: "creator" | "pack" | "archive", slug: string) =>
    (await readCommunityQueue(pool,owner.session,false,{ kind,state:"open" }))!.find((row) => row.slug===slug)!;
  const withdraw = async (kind: "creator" | "pack" | "archive", slug: string) =>
    command("SELECT public.decide_community_report($1,$2,1,'withdraw',NULL,'Public revision reviewed') AS value",
      [owner.session,(await report(kind,slug)).id]);
  expect((await report("creator",creator)).canWithdraw).toBe(false);
  expect(await withdraw("creator",creator)).toBe("conflict");
  expect(await readCreator(pool,creator)).toMatchObject({ title:"Updated creator" });
  expect(await withdraw("pack",pack)).toBe("ok");
  expect(await readPack(pool,pack)).toBeNull();
  expect(await withdraw("archive",archive)).toBe("ok");
  expect(await readArchive(pool,archive)).toBeNull();
});

test("bulk onboarding plans read-only, resumes dependencies and keeps independent review", async () => {
  const author = await account("bulk-author");
  await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES ($1,'admin')", [author.id]);
  const full = readInitialContent();
  const options = { selection: "all" } as const;
  await expect(runBulkContent(pool, editor.session, full, { ...options, apply: true })).rejects.toThrow("owner or administrator");
  const fullPlan = await runBulkContent(pool, author.session, full, options);
  expect(new Set(fullPlan.rows.map(({ id }) => id)).size).toBe(fullPlan.rows.length);
  expect(fullPlan.rows.filter(({ slug }) => slug === "anime-manga").map(({ id }) => id)).toEqual(
    ["taxonomy/directory/anime-manga", "taxonomy/fandom/anime-manga"],
  );
  expect(fullPlan.counts.conflict).toBe(0);
  expect(fullPlan.counts.skipped).toBeGreaterThanOrEqual(4);
  expect(fullPlan.counts.published).toBeGreaterThanOrEqual(4);
  expect(await ddl.query("SELECT 1 FROM public.resource_submission WHERE proposer_id=$1", [author.id]).then(({ rowCount }) => rowCount)).toBe(0);
  const resource = "bulk-fixture-resource";
  const fandom = "bulk-fixture-fandom";
  const archive = "bulk-fixture-archive";
  const creator = "bulk-fixture-creator";
  const pack = "bulk-fixture-pack";
  const evidence = { status: "verified", url: "https://example.org/editorial", checkedAt: "2026-12-01" } as const;
  const items = [{ kind: "resource", slug: resource }, { kind: "archive", slug: archive },
    { kind: "fandom", slug: fandom }, { kind: "creator", slug: creator }] as const;
  const batch: typeof full = {
    taxonomy: { directory: [{ slug: "bulk-editorial", name: "Bulk editorial" }], fandom: [], tags: [] },
    resources: [{ slug: resource, title: "Bulk resource", url: "https://example.org/bulk", description: "Editorial fixture",
      category: "bulk-editorial", tags: [], evidence, alternatives: [{ slug: "mdn-web-docs", reason: "Fixture alternative" }] },
    { ...full.resources.find(({ slug }) => slug === "mdn-web-docs")!, alternatives: [] }],
    fandoms: [{ slug: fandom, mode: "draft", originalName: "Bulk fixture", evidence, resources: [resource], creators: [creator], packs: [pack],
      draft: { ...draft, title: "Bulk fandom", aliases: ["一括資料"] } }],
    archive: [{ slug: archive, kind: "trend", evidence, document: {
      title: "Bulk archive", summary: "Editorial fixture", sources: [{ url: evidence.url, context: "Fixture source", observed: evidence.checkedAt, availability: "unknown" }],
      events: [], origin: { status: "unknown", justification: "", source: null },
    } }],
    creators: [{ slug: creator, affiliation: "independent-community", evidence, profile: {
      title: "Bulk creator", summary: "Editorial fixture", description: "Editorial reference", aliases: [],
      classifications: ["artist"], tags: [], evidence: [{ url: evidence.url, note: "Fixture source" }],
      accounts: [{ platform: "website", url: "https://example.org/bulk-creator", handle: "Bulk creator", primary: true, observed: evidence.checkedAt }],
      links: [{ kind: "fandom", slug: fandom }],
    } }],
    packs: [{ slug: pack, draft: { title: "Bulk starter pack", description: "Editorial fixture", banner: "atlas", fandom, tags: ["literature"], items: [...items] } }],
  };
  const apply = { ...options, apply: true } as const;
  expect((await runBulkContent(pool, author.session, batch, { ...apply, limit: 1 })).counts.created).toBe(1);
  expect((await runBulkContent(pool, author.session, batch, apply)).counts).toMatchObject({ created: 3, pending: 4 });
  expect((await runBulkContent(pool, author.session, batch, apply)).counts.created).toBe(0);
  expect(await searchPublic(pool, { q: "Bulk", page: 1 }).then(({ rows }) => rows)).toEqual([]);
  const { rows: [proposal] } = await ddl.query<{ id: string }>("SELECT id FROM public.resource_submission WHERE payload->>'slug'=$1", [resource]);
  const review = (actor: Actor) => command("SELECT public.editorial_review($1,$2,NULL,'approve','editorial fixture') AS value", [actor.session, proposal.id]);
  expect(await review(author)).toBe("self_review");
  expect(await review(owner)).toBe("published");
  expect(await mutate(author, "publish", fandom, 1)).toBe("self_review");
  const foundationRows = (await runBulkContent(pool, owner.session, batch, { selection: "foundation" })).rows;
  const foundationSelection = await Promise.all(foundationRows.filter(({ slug }) => slug === fandom || slug === archive).map(async (row) => {
    const review = await loadBulkReview(pool, owner.session, row);
    expect(review?.eligible).toBe(true);
    return row.id + "|" + review!.token;
  }));
  expect(await reviewBulkSelection(pool, owner.session, foundationRows, foundationSelection))
    .toMatchObject([{ status: "ok" }, { status: "ok" }]);
  const depend = { selection: "dependencies", apply: true } as const;
  expect((await runBulkContent(pool, author.session, batch, depend)).rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ module: "creators", state: "created" }),
    expect.objectContaining({ module: "packs", state: "pending" }),
    expect.objectContaining({ module: "associations", state: "created" }),
    expect.objectContaining({ module: "alternatives", state: "created" }),
  ]));
  expect(await changeCreator(pool, owner.session, "publish", creator, 1, { publicationNote: "Internal Creator evidence check" })).toBe("ok");
  expect((await runBulkContent(pool, author.session, batch, depend)).counts.created).toBe(1);
  const resumed = await runBulkContent(pool, owner.session, batch, depend);
  expect(resumed.counts.created).toBe(0);
  const proposed = resumed.rows.find((row) => row.module === "associations")!;
  expect(proposed).toMatchObject({ state: "draft", href: "/admin/fandoms/" + fandom, association: { fandom, resource } });
  const queued = async () => (await pendingFandomAssociations(pool, author.session))?.rows.find((row) => row.slug === fandom);
  expect(await pendingFandomAssociations(pool, scoped.session)).toBeNull();
  expect(await queued()).toMatchObject({ pending: 1, approvable: 0 });
  const restricted = await loadBulkReview(pool, author.session, proposed);
  expect(restricted?.eligible).toBe(false);
  const original = proposed.id + "|" + restricted!.token;
  expect(await reviewBulkSelection(pool, author.session, resumed.rows, [original])).toMatchObject([{ status: "ineligible" }]);
  expect((await loadBulkReview(pool, owner.session, proposed))?.eligible).toBe(true);
  expect(resumed.rows).toContainEqual(expect.objectContaining({ module: "alternatives", state: "draft", href: expect.stringMatching(/^\/admin\/reviews\//) }));
  expect(await readPublicResource(db, resource)).toMatchObject({ revision: 1, alternatives: [] });
  expect(await mutatePack(pool, author.session, "publish", pack, 1, {})).toBe("self_review");
  expect(await mutatePack(pool, owner.session, "publish", pack, 1, {})).toBe("ok");
  const recorded = await ddl.query(`SELECT action,publication_reason,editorial_note FROM public.audit_event
    WHERE publication_reason IS NOT NULL AND (target_id=ANY($1::text[])
      OR target_id=(SELECT id::text FROM netlore_archive.archive_entry WHERE slug=$2)) ORDER BY action`, [[fandom, creator, pack], archive]);
  expect(recorded.rows).toEqual([
    { action: "archive.publish", publication_reason: "Initial publication by authorized staff.", editorial_note: null },
    { action: "creator.change", publication_reason: "Initial publication by authorized staff.", editorial_note: "Internal Creator evidence check" },
    { action: "fandom.change", publication_reason: "Initial publication by authorized staff.", editorial_note: null },
    { action: "starter_pack.change", publication_reason: "Initial publication by authorized staff.", editorial_note: null },
  ]);
  expect(await command("SELECT public.platform_snapshot($1)::text AS value", [owner.session])).toContain("Internal Creator evidence check");
  expect(await command("SELECT public.platform_snapshot($1)::text AS value", [other.session])).toBeNull();
  expect((await loadPublicGraph(pool, [{ kind: "pack", slug: pack }])).nodes.map(({ slug }) => slug)).toEqual([archive, creator, fandom, pack, resource]);
  expect(await readPack(pool, pack)).toMatchObject({ items: items.map(({ kind, slug }) => ({ kind, slug })) });

  expect(await command("SELECT public.set_editorial_publication_policy($1,true) AS value", [owner.session])).toBe("ok");
  try {
    expect(await mutate(author, "edit", fandom, 1, { ...batch.fandoms[0].draft, title: "Trusted fandom revision" })).toBe("ok");
    expect(await mutate(author, "publish", fandom, 1)).toBe("conflict");
    expect(await mutate(author, "publish", fandom, 2)).toBe("ok");
    expect(await changeCreator(pool, author.session, "edit", creator, 1, batch.creators[0].profile)).toBe("ok");
    expect(await changeCreator(pool, author.session, "publish", creator, 2, {})).toBe("ok");
    expect(await mutatePack(pool, author.session, "edit", pack, 1, batch.packs[0].draft)).toBe("ok");
    expect(await mutatePack(pool, author.session, "publish", pack, 2, {})).toBe("ok");
    expect(await command("SELECT public.propose_archive($1,$2,'trend',false,1,$3,$4) AS value",
      [author.session, archive, randomUUID(), batch.archive[0].document])).toBe("saved");
    expect(await command("SELECT public.decide_archive($1,$2,2,'publish') AS value", [editor.session, archive])).toBe("denied");
    expect(await command("SELECT public.decide_archive($1,$2,2,'publish') AS value", [author.session, archive])).toBe("ok");
    const association = (await fandomStaff(pool, author.session, fandom, null, false))!.links.find((ref) => ref.slug === resource)!;
    expect(association.canApprove).toBe(true);
    expect(await queued()).toMatchObject({ pending: 1, approvable: 1 });
    expect(await reviewBulkSelection(pool, author.session, resumed.rows, [original])).toMatchObject([{ status: "changed" }]);
    const current = await loadBulkReview(pool, author.session, proposed);
    expect(current).toMatchObject({ eligible: true, token: "2:" + association.token });
    const choice = proposed.id + "|" + current!.token;
    expect(await reviewBulkSelection(pool, author.session, resumed.rows, [choice])).toMatchObject([{ status: "ok" }]);
    expect(await queued()).toBeUndefined();
    expect(await reviewBulkSelection(pool, author.session, resumed.rows, [choice])).toMatchObject([{ status: "changed" }]);
    const associations = await runBulkContent(pool, owner.session, batch, { selection: "associations" });
    expect(associations.rows).toContainEqual(expect.objectContaining({ module: "associations", state: "reused" }));
    const inventory = await pool.query<{ data: { slug: string; state: string }[] }>(
      "SELECT public.editorial_studio_inventory($1) AS data", [author.session]);
    expect(inventory.rows[0].data).toContainEqual(expect.objectContaining({ slug: pack, state: "published" }));
    expect(await command("SELECT public.editorial_studio_inventory($1)::text AS value", [scoped.session])).toBeNull();
  } finally {
    expect(await command("SELECT public.set_editorial_publication_policy($1,false) AS value", [owner.session])).toBe("ok");
  }
}, 15_000);

test("staff Resource import has its own budget and bulk approval keeps per-record decisions", async () => {
  const author = await account("bulk-staff-intake");
  await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES ($1,'admin')", [author.id]);
  const full = readInitialContent();
  const sample = full.resources.find((row) => row.evidence.status === "verified")!;
  const batch = { ...full, fandoms: [], creators: [], archive: [], packs: [],
    taxonomy: { directory: [{ slug: "staff-intake", name: "Staff intake" }], fandom: [], tags: [] },
    resources: Array.from({ length: 8 }, (_, index) => ({ ...sample, slug: "staff-intake-" + index,
      title: "Staff intake " + index, url: "https://example.org/staff-intake/" + index, category: "staff-intake", alternatives: [] })),
  };
  const apply = { selection: "foundation", apply: true, limit: 50 } as const;
  const staffBatch = bulkBatchId(batch);
  expect(await command("SELECT public.begin_staff_content_import($1,$2,'resources',50)::text AS value", [editor.session, staffBatch])).toBeNull();
  expect(await command("SELECT public.staff_editorial_submit($1,NULL,NULL,NULL,$2,'{}') AS value", [author.session, randomUUID()])).toBe("denied");
  expect((await runBulkContent(pool, author.session, batch, apply)).counts).toMatchObject({ created: 6, pending: 3 });
  const run = await runBulkContent(pool, author.session, batch, { ...apply, staffBatch, limit: 2 });
  expect(run.counts).toMatchObject({ created: 2, pending: 1 });
  expect((await runBulkContent(pool, author.session, batch, apply)).counts).toMatchObject({ created: 0, pending: 1 });
  expect((await runBulkContent(pool, author.session, batch, { ...apply, staffBatch })).counts.created).toBe(1);
  expect((await runBulkContent(pool, author.session, batch, { ...apply, staffBatch })).counts.created).toBe(0);
  const plan = await runBulkContent(pool, owner.session, batch, { selection: "resources" });
  expect(plan.counts.draft).toBe(8);
  const [first, second] = plan.rows;
  const item = await loadBulkReview(pool, owner.session, first);
  expect(item?.eligible).toBe(true);
  const selection = [first.id + "|" + item!.token, second.id + "|stale"];
  expect(await reviewBulkSelection(pool, author.session, plan.rows, selection, "Independent fixture review"))
    .toMatchObject([{ status: "ineligible" }, { status: "changed" }]);
  expect(await reviewBulkSelection(pool, owner.session, plan.rows, selection, "Independent fixture review"))
    .toMatchObject([{ status: "published" }, { status: "changed" }]);
  expect(await readPublicResource(db, first.slug)).not.toBeNull();
  expect(await readPublicResource(db, second.slug)).toBeNull();
  const remaining = await loadBulkReview(pool, author.session, second);
  expect(remaining).toMatchObject({ eligible: false, detail: expect.stringContaining("Independent review") });
  const ownerBatch = { ...batch, resources: [{ ...batch.resources[0], slug: "owner-intake-resource",
    title: "Owner intake Resource", url: "https://example.org/owner-staff-intake" }] };
  expect((await runBulkContent(pool, owner.session, ownerBatch, { ...apply, staffBatch: bulkBatchId(ownerBatch) })).counts.created).toBe(1);
  const ownerPlan = await runBulkContent(pool, owner.session, ownerBatch, { selection: "resources" });
  const ownerDraft = ownerPlan.rows[0];
  const pending = await loadBulkReview(pool, owner.session, ownerDraft);
  expect(pending).toMatchObject({ eligible: false });
  expect(await command("SELECT public.set_editorial_publication_policy($1,true) AS value", [owner.session])).toBe("ok");
  try {
    expect(await loadBulkReview(pool, owner.session, ownerDraft)).toMatchObject({ eligible: true, token: pending!.token });
    expect(await reviewBulkSelection(pool, owner.session, ownerPlan.rows, [ownerDraft.id + "|" + pending!.token]))
      .toMatchObject([{ status: "published" }]);
    expect(await loadBulkReview(pool, author.session, second)).toMatchObject({ eligible: true, token: remaining!.token });
    await expect(reviewBulkSelection(pool, other.session, plan.rows, [second.id + "|" + remaining!.token], "Fixture reason"))
      .rejects.toThrow("owner or administrator");
    expect(await reviewBulkSelection(pool, author.session, plan.rows, [second.id + "|" + remaining!.token], "Trusted intake review"))
      .toMatchObject([{ status: "published" }]);
    expect(await readPublicResource(db, second.slug)).not.toBeNull();
  } finally {
    expect(await command("SELECT public.set_editorial_publication_policy($1,false) AS value", [owner.session])).toBe("ok");
  }
});

test("confirmed dependency batches include verified prerequisites and resume within the staff quota", async () => {
  const admin = await account("dependency-operator");
  await ddl.query("INSERT INTO public.role_assignment(user_id,role) VALUES($1,'admin')", [admin.id]);
  const full = readInitialContent();
  const anilist = full.resources.find(({ slug }) => slug === "anilist")!;
  const myAnimeList = full.resources.find(({ slug }) => slug === "myanimelist")!;
  const batch = { ...full, fandoms: [], creators: [], archive: [], packs: [],
    resources: [{ ...anilist, category: "web-development" }, { ...myAnimeList, category: "web-development", alternatives: [] },
      { ...myAnimeList, category: "web-development", alternatives: [], slug: "unrelated-intake", url: "https://example.org/unrelated-intake" }],
  };
  const scope = { selection: "eligible-dependencies" } as const;
  const plan = () => runBulkContent(pool, admin.session, batch, scope);
  const apply = (ids: string[], actor = admin) => runBulkContent(pool, actor.session, batch,
    { ...scope, apply: true, limit: ids.length, staffBatch: bulkBatchId(batch), ids });
  expect((await plan()).rows.filter(({ state }) => state === "ready").map(({ id }) => id))
    .toEqual(["resources/anilist", "resources/myanimelist"]);
  await expect(apply(["resources/myanimelist"], editor)).rejects.toThrow("owner or administrator");
  await expect(apply(Array.from({ length: 51 }, (_, index) => `resources/example-${index}`))).rejects.toThrow("bounded set");
  expect((await apply(["resources/myanimelist"])).counts.created).toBe(1);
  expect((await plan()).rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "resources/myanimelist", state: "draft" }),
    expect.objectContaining({ id: "alternatives/anilist", state: "pending" }),
  ]));
  const next = await apply(["resources/myanimelist", "resources/anilist", "resources/unrelated-intake"]);
  expect(next.rows.map(({ id, state }) => ({ id, state }))).toEqual([
    { id: "resources/anilist", state: "created" }, { id: "resources/myanimelist", state: "draft" },
  ]);
  for (let index = 0; index < 4; index++) {
    expect((await apply(["resources/myanimelist"])).counts).toMatchObject({ created: 0, draft: 1 });
  }
  await expect(apply(["resources/anilist"])).rejects.toThrow("Staff import batch limit reached");
  const { rows } = await ddl.query("SELECT payload->>'slug' AS slug FROM public.resource_submission WHERE proposer_id=$1 ORDER BY slug", [admin.id]);
  expect(rows).toEqual([{ slug: "anilist" }, { slug: "myanimelist" }]);
  expect(await readPublicResource(db, "myanimelist")).toBeNull();
});
