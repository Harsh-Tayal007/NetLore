import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAppDb, withOwner } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { listDirectory, listDirectoryPaths, readPublicResource } from "../src/modules/directory/repository";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { setResourceWatch } from "../src/modules/directory/watchlist";
import { listBookmarks, saveBookmark } from "../src/modules/library/repository";
import { bootstrapOwner } from "../src/modules/platform/access";
import { createAuth } from "../src/modules/platform/auth/auth";
import { handleAuthPost } from "../src/modules/platform/auth/requests";
import { handleAccountArchive } from "../src/modules/platform/release/account-requests";
import { readRightsRequests } from "../src/modules/platform/release/rights";
import { readOperations } from "../src/modules/platform/operations";
import { normalizePrivateUrl } from "../src/shared/private-url";
import {
  archivePaths, archiveVoteState, listArchive, listArchiveGraveyard, listArchiveRewind, listNotableArchive,
  publishedArchiveBookmarkUrl, readArchive, relatedArchive, staffArchiveEntry,
} from "../src/modules/archive/repository";
import { emptyTestDatabase } from "./support/postgres";

type Actor = { id: string; session: string; cookie: string; handle: string; email: string };
type Settings = NonNullable<Parameters<typeof handleAccountArchive>[1]>;
const origin = "http://127.0.0.1:3000";
const secret = "release-integration-only-test-secret";
let ddl: Pool;
let settings: Settings;
const codes: { email: string; code: string }[] = [];
let owner: Actor;
let firstAdmin: Actor;
let secondAdmin: Actor;
let member: Actor;
let neighbor: Actor;

async function account(name: string, role?: "admin" | "owner") {
  const email = `${name}@example.test`;
  const response = await settings.auth.api.signUpEmail({ body: { email,name,password: "release-fixture-only-password" },asResponse: true });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  if (!cookie) throw Error("Expected fixture session");
  const active = await settings.auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!active) throw Error("Expected authenticated fixture");
  const id = active.user.id;
  const { rows: [row] } = await ddl.query<{ handle: string }>("SELECT handle FROM app_user WHERE id=$1",[id]);
  const actor = { id,email,cookie,session: active.session.id,handle: row.handle };
  if (role === "owner") expect(await bootstrapOwner(ddl,actor.handle)).toBe("ok");
  if (role === "admin") await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES($1,'admin')",[id]);
  if (role) await prove(actor);
  return actor;
}

async function prove(actor: Actor) {
  await ddl.query("UPDATE auth_user SET two_factor_enabled=true WHERE id=$1",[actor.id]);
  const id = randomUUID();
  await ddl.query("INSERT INTO auth_two_factor(id,secret,backup_codes,user_id,verified) VALUES($1,'fixture','fixture',$2,true)",[id,actor.id]);
  await ddl.query("INSERT INTO staff_mfa_proof(session_id,factor_id,method) VALUES($1,$2,'totp')",[actor.session,id]);
}

beforeAll(async () => {
  const pools = await emptyTestDatabase();
  ddl = pools.ddl;
  expect(await migrate(ddl)).toContain("011_release_gate.sql");
  const auth = createAuth(pools.runtime,{ origin,secret,registrationOpen: true,
    sendVerification: async (message) => { codes.push(message); } });
  settings = { auth,pool: pools.runtime,db: createAppDb(pools.runtime),origin,registrationOpen: true,recoveryEnabled: false,verificationEnabled: true,rateSecret: secret };
  [owner,firstAdmin,secondAdmin,member,neighbor] = await Promise.all([
    account("release-owner","owner"),account("first-admin","admin"),account("second-admin","admin"),account("release-member"),account("neighbor"),
  ]);
  const source = await readFile(new URL("../docs/directory-seed.json",import.meta.url),"utf8");
  await publishDirectorySeed(ddl,owner.handle,parseDirectorySeed(source,"2026-12-02"));
},20_000);

afterAll(async () => { await Promise.all([ddl?.end(),settings?.pool.end()]); });

function post(path: string, body: object, actor?: Actor, sender = origin) {
  return handleAuthPost(new Request(`${origin}/api/auth/${path}`,{ method: "POST",headers: { origin: sender,cookie: actor?.cookie ?? "","content-type": "application/json" },body: JSON.stringify(body) }),settings.auth,settings);
}

async function command(sql: string, args: unknown[]) {
  const { rows: [row] } = await settings.pool.query<{ value: string }>(sql,args);
  return row.value;
}

const archiveFixture = {
  title: "A documented editorial entry", summary: "Original staff-written context",
  sources: [{ url: "https://www.iana.org/example", context: "Public reference", observed: "2026-01-02", availability: "unknown" }],
  events: [{ precision: "month", date: "2020-05", detail: "Mention documented", source: 1 },
    { precision: "unknown", date: null, detail: "Date unavailable", source: null }],
  origin: { status: "earliest_documented", justification: "Earliest recorded source", source: 1 },
};
const proposeArchive = "SELECT public.propose_archive($1,$2,'trend',$3,$4,$5,$6) AS value";
const decideArchive = "SELECT public.decide_archive($1,$2,$3,$4) AS value";

test("editorial archive publishes only independently reviewed revisions and removes withdrawn entries", async () => {
  const pool = settings.pool;
  expect(await command("SELECT public.set_editorial_publication_policy($1,$2) AS value",[owner.session,false])).toBe("ok");
  const slug = "documented-entry";
  const args = [firstAdmin.session, slug, true, null, randomUUID(), archiveFixture];
  expect(await command(proposeArchive, [neighbor.session, ...args.slice(1)])).toBe("denied");
  expect(await command(proposeArchive, args)).toBe("saved");
  expect(await command(proposeArchive, args)).toBe("saved");
  expect(await staffArchiveEntry(pool, neighbor.session, slug, null)).toBeNull();
  expect(await staffArchiveEntry(pool, firstAdmin.session, slug, null)).toMatchObject({ selected: { number: 1, canReview: false } });
  expect(await readArchive(pool, slug)).toBeNull();
  expect((await listArchive(pool, null, null, "documented editorial")).items).toHaveLength(0);
  expect(await relatedArchive(pool, "other-entry", "trend")).toEqual([]);
  expect(await publishedArchiveBookmarkUrl(pool, origin, slug)).toBeUndefined();
  expect(await archivePaths(pool)).toEqual(["/archive", "/culture/hall-of-fame", "/culture/ratios", "/culture/rewind", "/culture/graveyard"]);
  await expect(pool.query("SELECT * FROM netlore_archive.archive_revision")).rejects.toMatchObject({ code: "42501" });
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=clock_timestamp() WHERE session_id=$1",[firstAdmin.session]);
  expect(await command(decideArchive, [firstAdmin.session, slug, 1, "publish"])).toBe("self_review");
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=now()-interval '6 minutes' WHERE session_id=$1",[secondAdmin.session]);
  expect(await command(decideArchive, [secondAdmin.session, slug, 1, "publish"])).toBe("ok");
  expect(await readArchive(pool, slug)).toEqual({ slug, kind: "trend", revision: 1, document: archiveFixture });
  expect((await listArchive(pool, null, null, "documented editorial")).items.map((item) => item.slug)).toEqual([slug]);
  expect((await listArchive(pool, null, null, "staff written context")).items.map((item) => item.slug)).toEqual([slug]);
  expect((await listArchive(pool, null, null, "public reference")).items).toHaveLength(0);
  expect((await listArchive(pool, null, "trend", "documented editorial")).items.map((item) => item.slug)).toEqual([slug]);
  expect((await listArchive(pool, null, "meme", "documented editorial")).items).toEqual([]);
  expect(await relatedArchive(pool, "other-entry", "trend")).toEqual([{ slug, title: archiveFixture.title }]);
  expect(await relatedArchive(pool, slug, "trend")).toEqual([]);
  const bookmarkUrl = await publishedArchiveBookmarkUrl(pool, origin, slug);
  expect(bookmarkUrl).toBe(origin + "/archive/" + slug);
  expect(await publishedArchiveBookmarkUrl(pool, origin, "//other.example")).toBeUndefined();
  const bookmarkDraft = normalizePrivateUrl(bookmarkUrl!)!;
  expect(await saveBookmark(settings.db, firstAdmin.id, { ...bookmarkDraft, title: null, note: null })).toMatchObject({ outcome: "saved" });
  expect((await listBookmarks(settings.db, neighbor.id, null)).bookmarks).toEqual([]);
  expect(await archivePaths(pool)).toContain("/archive/" + slug);
  expect((await listArchive(pool, null)).items).toContainEqual({
    slug, kind: "trend", title: archiveFixture.title, summary: archiveFixture.summary,
  });

  for (const title of ["First replacement", "Competing replacement"]) {
    expect(await command(proposeArchive, [firstAdmin.session, slug, false, 1, randomUUID(), { ...archiveFixture, title }])).toBe("saved");
  }
  expect((await readArchive(pool, slug))?.document.title).toBe(archiveFixture.title);
  const results = await Promise.all([2, 3].map((number) => command(decideArchive, [secondAdmin.session, slug, number, "publish"])));
  expect(results.sort()).toEqual(["conflict", "ok"]);
  const latest = await readArchive(pool, slug);
  expect((await listArchive(pool, null, null, "documented editorial")).items).toHaveLength(0);
  expect((await listArchive(pool, null, null, "replacement")).items.map((item) => item.slug)).toEqual([slug]);
  expect(await command(decideArchive, [secondAdmin.session, slug, 1, "hide"])).toBe("conflict");
  expect(await command(decideArchive, [secondAdmin.session, slug, latest!.revision, "hide"])).toBe("ok");
  expect(await readArchive(pool, slug)).toBeNull();
  expect((await listArchive(pool, null, null, "replacement")).items).toHaveLength(0);
  expect(await relatedArchive(pool, "other-entry", "trend")).toEqual([]);
  expect(await publishedArchiveBookmarkUrl(pool, origin, slug)).toBeUndefined();
  expect((await listBookmarks(settings.db, firstAdmin.id, null)).bookmarks).toMatchObject([{ originalUrl: bookmarkUrl }]);
  expect(await archivePaths(pool)).not.toContain("/archive/" + slug);
  expect((await listArchive(pool, null)).items).toHaveLength(0);
  expect(await staffArchiveEntry(pool, firstAdmin.session, slug, null)).toMatchObject({ state: "hidden" });
  expect((await ddl.query("SELECT action FROM audit_event WHERE target_type='archive' ORDER BY id")).rows.map(({ action }) => action))
    .toEqual(["archive.publish", "archive.publish", "archive.hide"]);
});

test("archive constraints fail atomically for invalid URLs or evidence references", async () => {
  expect(await command(proposeArchive, [firstAdmin.session, "invalid-base", true, 1, randomUUID(), archiveFixture])).toBe("invalid");
  expect(await staffArchiveEntry(settings.pool, firstAdmin.session, "invalid-base", null)).toBeNull();
  const fixtures = [
    { ...archiveFixture, sources: [{ ...archiveFixture.sources[0], url: "javascript:example()" }] },
    { ...archiveFixture, events: [{ ...archiveFixture.events[0], source: 2 }] },
    { ...archiveFixture, origin: { status: "confirmed", source: null, justification: "No citation" } },
  ];
  for (const [i, document] of fixtures.entries()) {
    const slug = "invalid-entry-" + i;
    expect(await command(proposeArchive, [firstAdmin.session, slug, true, null, randomUUID(), document])).toBe("invalid");
    expect(await staffArchiveEntry(settings.pool, firstAdmin.session, slug, null)).toBeNull();
  }
});

test("Rewind and Graveyard use eligible events and evidence from the current published revision", async () => {
  const pool = settings.pool;
  const slug = "rewind-visibility";
  const document = {
    ...archiveFixture,
    sources: [
      { url: "https://www.iana.org/removed?tracking=hidden", context: "A documented unavailable source", observed: "2026-01-02", availability: "removed" },
      { url: "https://www.iana.org/still-available", context: "Still available", observed: "2026-01-02", availability: "available" },
      { url: "https://www.iana.org/unknown", context: "Availability uncertain", observed: null, availability: "unknown" },
      { url: "https://www.iana.org/removed-undated", context: "Unavailable on an unknown date", observed: null, availability: "removed" },
    ],
    events: [
      { precision: "year", date: "2019", detail: "A year-only event", source: 1 },
      { precision: "month", date: "2020-05", detail: "A month-only event", source: 1 },
      { precision: "day", date: "2020-05-02", detail: "A day-level event", source: 2 },
      { precision: "unknown", date: null, detail: "An undated event", source: null },
    ],
  };
  expect(await command(proposeArchive, [firstAdmin.session, slug, true, null, randomUUID(), document])).toBe("saved");
  const rewind = async (year: number | null) => (await listArchiveRewind(pool, year)).items.filter((row) => row.slug === slug);
  const graveyard = async () => (await listArchiveGraveyard(pool)).items.filter((row) => row.slug === slug);
  expect(await rewind(null)).toEqual([]);
  expect(await graveyard()).toEqual([]);
  expect(await command(decideArchive, [secondAdmin.session, slug, 1, "publish"])).toBe("ok");
  expect((await rewind(null)).map(({ date }) => date)).toEqual(["2020-05-02", "2020-05", "2019"]);
  expect((await rewind(2019)).map(({ date, source }) => [date, source])).toEqual([["2019", 1]]);
  expect(await rewind(2021)).toEqual([]);
  expect(await graveyard()).toEqual([
    { slug, title: archiveFixture.title, position: 1, date: "2026-01-02", context: "A documented unavailable source" },
    { slug, title: archiveFixture.title, position: 4, date: null, context: "Unavailable on an unknown date" },
  ]);
  await expect(pool.query("SELECT * FROM netlore_archive.archive_evidence")).rejects.toMatchObject({ code: "42501" });
  await expect(pool.query("SELECT * FROM netlore_archive.archive_event")).rejects.toMatchObject({ code: "42501" });

  const revised = { ...document, sources: document.sources.map((source) => ({ ...source, availability: "available" })),
    events: [{ precision: "year", date: "2022", detail: "The current documented event", source: 1 }] };
  expect(await command(proposeArchive, [firstAdmin.session, slug, false, 1, randomUUID(), revised])).toBe("saved");
  expect(await rewind(2022)).toEqual([]);
  expect(await graveyard()).toHaveLength(2);
  expect(await command(decideArchive, [secondAdmin.session, slug, 2, "publish"])).toBe("ok");
  expect((await rewind(null)).map(({ date }) => date)).toEqual(["2022"]);
  expect(await graveyard()).toEqual([]);
  expect(await command(proposeArchive, [firstAdmin.session, slug, false, 2, randomUUID(), document])).toBe("saved");
  expect(await command(decideArchive, [secondAdmin.session, slug, 3, "publish"])).toBe("ok");
  expect(await graveyard()).toHaveLength(2);
  expect(await command(decideArchive, [secondAdmin.session, slug, 3, "hide"])).toBe("ok");
  expect(await rewind(null)).toEqual([]);
  expect(await graveyard()).toEqual([]);
});

test("archive feeds page across tied and unknown dates without dropping or duplicating rows", async () => {
  const pool = settings.pool;
  const slugs = Array.from({ length: 4 }, (_, index) => "feed-page-" + index);
  for (const slug of slugs) {
    const document = {
      ...archiveFixture,
      sources: Array.from({ length: 8 }, (_, index) => ({
        url: "https://www.iana.org/reference-" + index,
        context: "Editorial reference " + index,
        observed: index < 3 ? "2025-01-01" : null,
        availability: "removed",
      })),
      events: Array.from({ length: 10 }, (_, index) => ({
        precision: "month", date: "2020-05", detail: "Documented event " + index, source: 1,
      })),
    };
    expect(await command(proposeArchive, [firstAdmin.session, slug, true, null, randomUUID(), document])).toBe("saved");
    expect(await command(decideArchive, [secondAdmin.session, slug, 1, "publish"])).toBe("ok");
  }
  const rewind = await listArchiveRewind(pool, 2020);
  const remaining = await listArchiveRewind(pool, 2020, rewind.next);
  expect(rewind.next).toBe("2020-05~feed-page-1~6");
  expect(remaining.next).toBeNull();
  expect(rewind.items.concat(remaining.items).map(({ slug, position }) => slug + ":" + position))
    .toEqual([...slugs].reverse().flatMap((slug) => Array.from({ length: 10 }, (_, index) => slug + ":" + (10 - index))));

  const graveyard = await listArchiveGraveyard(pool);
  const rest = await listArchiveGraveyard(pool, graveyard.next);
  expect(graveyard.next).toBe("undated~feed-page-1~6");
  expect(rest.next).toBeNull();
  const dateGroups = [[3, 2, 1], [8, 7, 6, 5, 4]];
  expect(graveyard.items.concat(rest.items).map(({ slug, position }) => slug + ":" + position))
    .toEqual(dateGroups.flatMap((group) => [...slugs].reverse().flatMap((slug) => group.map((position) => slug + ":" + position))));
});

test("manual counts require separate owner or admin publication and remain scoped to the approved ratio revision", async () => {
  const pool = settings.pool;
  const slug = "manual-ratio";
  const propose = "SELECT public.propose_archive($1,$2,$3,$4,$5,$6,$7) AS value";
  const share = "SELECT public.publish_archive_counts($1,$2,$3) AS value";
  const withdraw = "SELECT public.withdraw_archive_counts($1,$2,$3) AS value";
  const ratio = { originalUrl: "https://www.iana.org/original", responseUrl: "https://www.iana.org/response",
    relation: "quote", observed: "2026-01-02", source: 1, originalLikes: "0", responseLikes: "9223372036854775807" };
  const document = { ...archiveFixture, ratio };
  const wrongKind = [firstAdmin.session, "trend-with-ratio", "trend", true, null, randomUUID(), document];
  expect(await command(propose, wrongKind)).toBe("invalid");
  expect(await command(propose, [firstAdmin.session, "bad-citation", "ratio", true, null, randomUUID(),
    { ...document, ratio: { ...ratio, source: 2 } }])).toBe("invalid");
  expect(await command(propose, [firstAdmin.session, "bad-url", "ratio", true, null, randomUUID(),
    { ...document, ratio: { ...ratio, originalUrl: "javascript:example()" } }])).toBe("invalid");
  expect(await command(propose, [firstAdmin.session, "same-post", "ratio", true, null, randomUUID(),
    { ...document, ratio: { ...ratio, responseUrl: ratio.originalUrl + "#discussion" } }])).toBe("invalid");
  expect(await command(propose, [firstAdmin.session, "future-observation", "ratio", true, null, randomUUID(),
    { ...document, ratio: { ...ratio, observed: "9999-12-31" } }])).toBe("invalid");
  expect(await staffArchiveEntry(pool, firstAdmin.session, "future-observation", null)).toBeNull();
  expect(await command(propose, [firstAdmin.session, slug, "ratio", true, null, randomUUID(), document])).toBe("saved");
  expect(await readArchive(pool, slug)).toBeNull();
  expect(await staffArchiveEntry(pool, neighbor.session, slug, 1)).toBeNull();
  expect((await staffArchiveEntry(pool, firstAdmin.session, slug, 1))?.selected?.ratio).toMatchObject(ratio);
  await expect(pool.query("SELECT reply_likes FROM netlore_archive.ratio_detail")).rejects.toMatchObject({ code: "42501" });
  expect(await command(decideArchive, [secondAdmin.session, slug, 1, "publish"])).toBe("ok");
  expect((await readArchive(pool, slug))?.ratio).toEqual({
    ...ratio, provenance: "manual", countsPublic: false, originalLikes: null, responseLikes: null,
  });
  expect((await listArchive(pool, null, "ratio")).items.map((item) => item.slug)).toEqual([slug]);

  expect(await command(propose, [firstAdmin.session, slug, "ratio", false, 1, randomUUID(), document])).toBe("saved");
  const editor = await account("archive-counts-editor");
  await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES($1,'editor')", [editor.id]);
  await prove(editor);
  expect(await command(share, [editor.session, slug, 2])).toBe("denied");
  expect(await command(share, [firstAdmin.session, slug, 2])).toBe("self_review");
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=now()-interval '6 minutes' WHERE session_id=$1", [secondAdmin.session]);
  expect(await command(share, [secondAdmin.session, slug, 2])).toBe("ok");
  expect((await readArchive(pool, slug))?.ratio).toEqual({ ...ratio, countsPublic: true, provenance: "manual" });

  expect(await command(withdraw, [editor.session, slug, 2])).toBe("denied");
  expect(await command(withdraw, [secondAdmin.session, slug, 1])).toBe("conflict");
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=now()-interval '6 minutes' WHERE session_id=$1", [secondAdmin.session]);
  const withdrawn = await Promise.all([1, 2].map(() => command(withdraw, [secondAdmin.session, slug, 2])));
  expect(withdrawn.sort()).toEqual(["counts_unavailable", "ok"]);
  expect(await readArchive(pool, slug)).toEqual({
    slug, kind: "ratio", revision: 2, document: archiveFixture,
    ratio: { ...ratio, provenance: "manual", countsPublic: false, originalLikes: null, responseLikes: null },
  });
  expect((await staffArchiveEntry(pool, firstAdmin.session, slug, 2))?.selected?.ratio).toMatchObject(ratio);
  expect((await ddl.query("SELECT value FROM audit_event WHERE action='archive.hide_counts' AND actor_id=$1",
    [secondAdmin.id])).rows).toEqual([{ value: "2" }]);
  expect(await command(share, [secondAdmin.session, slug, 2])).toBe("conflict");

  expect(await command(propose, [firstAdmin.session, slug, "ratio", false, 2, randomUUID(), document])).toBe("saved");
  expect(await command(share, [secondAdmin.session, slug, 3])).toBe("ok");
  expect((await readArchive(pool, slug))?.ratio?.countsPublic).toBe(true);
  expect(await command(decideArchive, [secondAdmin.session, slug, 3, "hide"])).toBe("ok");
  expect(await readArchive(pool, slug)).toBeNull();
  expect((await listArchive(pool, null, "ratio")).items).toHaveLength(0);
});

test("verification is signed-in, same-origin, one-time, and bound to the session email", async () => {
  const send = "email-otp/send-verification-otp";
  const verify = "email-otp/verify-email";
  expect((await post(send,{})).status).toBe(401);
  expect((await post(send,{},member,"https://other.example")).status).toBe(403);
  expect((await post(send,{ email: neighbor.email },member)).status).toBe(422);
  expect((await post(send,{},member)).status).toBe(200);
  const { code } = codes.find(({ email }) => email === member.email)!;
  const identifier = createHash("sha256").update(`email-verification-otp-${member.email}`).digest("base64url");
  const { rows: [stored] } = await ddl.query<{ value: string }>("SELECT value FROM auth_verification WHERE identifier=$1",[identifier]);
  expect(stored.value.split(":")[0]).toMatch(/^[0-9a-f]{64}$/);
  expect((await post(verify,{ code },neighbor)).ok).toBe(false);
  expect((await post(verify,{ code },member)).status).toBe(200);
  const active = await settings.auth.api.getSession({ headers: new Headers({ cookie: member.cookie }) });
  expect(active?.user.emailVerified).toBe(true);
  expect((await ddl.query("SELECT 1 FROM auth_verification WHERE identifier=$1",[identifier])).rowCount).toBe(0);
  expect((await settings.auth.api.getSession({ headers: new Headers({ cookie: neighbor.cookie }) }))?.user.emailVerified).toBe(false);
});

test("the request budget allows only the configured count across concurrent requests", async () => {
  const bucket = createHash("sha256").update(randomUUID()).digest("hex");
  const attempts = await Promise.all(Array.from({ length: 12 },async () => {
    const { rows: [row] } = await settings.pool.query<{ allowed: boolean }>("SELECT public.consume_auth_budget($1,5,60) AS allowed",[bucket]);
    return row.allowed;
  }));
  expect(attempts.filter(Boolean)).toHaveLength(5);
  await expect(settings.pool.query("SELECT bucket FROM auth_request_budget")).rejects.toMatchObject({ code: "42501" });
});

test("notable lists rank current publications by private, verified NetLore votes", async () => {
  const pool = settings.pool;
  const propose = "SELECT public.propose_archive($1,$2,'iconic',$3,$4,$5,$6) AS value";
  const vote = "SELECT public.cast_archive_vote($1,$2,$3,$4) AS value";
  const slugs = Array.from({ length: 21 }, (_, index) => "notable-post-" + index);
  for (const slug of slugs) {
    expect(await command(propose, [firstAdmin.session, slug, true, null, randomUUID(), archiveFixture])).toBe("saved");
    expect(await command(decideArchive, [secondAdmin.session, slug, 1, "publish"])).toBe("ok");
  }
  const firstList = await listNotableArchive(pool, 20);
  expect(firstList).toHaveLength(20);
  expect(await listNotableArchive(pool, 20)).toEqual(firstList);
  expect(await listNotableArchive(pool, 10)).toEqual(firstList.slice(0, 10));
  const slug = slugs.find((candidate) => !firstList.some((item) => item.slug === candidate))!;
  expect(await command(vote, ["unknown-session", slug, 1, 1])).toBe("denied");
  expect(await command(vote, [neighbor.session, slug, 1, 1])).toBe("verification_required");
  const votes = await Promise.all([1, 1].map((value) => command(vote, [member.session, slug, 1, value])));
  expect(votes).toEqual(["ok", "ok"]);
  expect((await listNotableArchive(pool, 10))[0]).toMatchObject({ slug, score: 1 });
  expect(await archiveVoteState(pool, null, slug, 1)).toEqual({ score: 1, vote: 0, signedIn: false, verified: false });
  expect(await archiveVoteState(pool, member.session, slug, 1)).toEqual({ score: 1, vote: 1, signedIn: true, verified: true });
  expect(await archiveVoteState(pool, neighbor.session, slug, 1)).toMatchObject({ score: 1, vote: 0 });
  await expect(pool.query("SELECT user_id FROM netlore_archive.archive_vote")).rejects.toMatchObject({ code: "42501" });
  expect(await command(vote, [member.session, slug, 1, -1])).toBe("ok");
  expect(await archiveVoteState(pool, member.session, slug, 1)).toMatchObject({ score: -1, vote: -1 });
  expect(await command(vote, [member.session, slug, 1, 0])).toBe("ok");
  expect(await archiveVoteState(pool, member.session, slug, 1)).toMatchObject({ score: 0, vote: 0 });
  expect(await command(vote, [member.session, slug, 1, 1])).toBe("ok");
  expect(await command(propose, [firstAdmin.session, slug, false, 1, randomUUID(), archiveFixture])).toBe("saved");
  expect(await command(decideArchive, [secondAdmin.session, slug, 2, "publish"])).toBe("ok");
  expect(await command(vote, [member.session, slug, 1, 1])).toBe("conflict");
  expect(await archiveVoteState(pool, member.session, slug, 2)).toMatchObject({ score: 0, vote: 0 });
  expect(await command(decideArchive, [secondAdmin.session, slug, 2, "hide"])).toBe("ok");
  expect(await archiveVoteState(pool, member.session, slug, 2)).toBeNull();
  expect((await listNotableArchive(pool, 20)).some((entry) => entry.slug === slug)).toBe(false);
});

test("rights requests are private, enforce independent review, and hide or restore the current revision", async () => {
  const slug = "mdn-web-docs";
  const submit = "SELECT public.submit_rights_request($1,$2,$3,$4) AS value";
  const decide = "SELECT public.review_rights_request($1,$2,$3,$4) AS value";
  expect(await command(submit,[member.session,slug,null,"private-rights-canary"])).toBe("ok");
  const request = (await readRightsRequests(settings.pool,member.session,false,null))![0];
  expect(await readRightsRequests(settings.pool,neighbor.session,false,null)).toEqual([]);
  expect(await readRightsRequests(settings.pool,member.session,true,null)).toBeNull();
  expect(await command(decide,[member.session,request.id,"accept","A reason"])).toBe("denied");
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=now()-interval '6 minutes' WHERE session_id=$1",[firstAdmin.session]);
  expect(await command(decide,[firstAdmin.session,request.id,"accept","Private decision"])).toBe("hidden");
  expect(await readPublicResource(settings.db,slug)).toBeNull();
  expect(await listDirectoryPaths(settings.db)).not.toContain(`/resources/${slug}`);
  expect((await listDirectory(settings.db,{ query: "private-rights-canary" }))?.items).toEqual([]);
  expect((await readRightsRequests(settings.pool,owner.session,false,null))?.[0]).toMatchObject({ slug,canAppeal: true,details: null,reason: null });
  expect(await command(submit,[neighbor.session,null,request.id,"Unrelated appeal"])).toBe("not_found");
  expect(await command(submit,[owner.session,null,request.id,"Independent appeal"])).toBe("ok");
  const appeal = (await readRightsRequests(settings.pool,secondAdmin.session,true,null))!.find((item) => item.kind === "appeal")!;
  expect(await command(decide,[firstAdmin.session,appeal.id,"accept","Prior reviewer"])).toBe("self_review");
  expect(await command(decide,[owner.session,appeal.id,"accept","Own appeal"])).toBe("self_review");
  expect(await command(decide,[secondAdmin.session,appeal.id,"accept","Reviewed source again"])).toBe("restored");
  expect(await readPublicResource(settings.db,slug)).toMatchObject({ revision: 1 });
  expect(await listDirectoryPaths(settings.db)).toContain(`/resources/${slug}`);
});

test("operations snapshots require an authorized session and return measured zero and sanitized job state", async () => {
  expect(await readOperations(settings.pool, member.session)).toBeNull();
  const empty = await readOperations(settings.pool, owner.session);
  expect(empty).toMatchObject({
    fetchReady: false, queue: { queued: 0, running: 0, expired: 0, dead: 0 }, lastCompletedAt: null, lastDelivery: null, workers: [],
  });
  const job = randomUUID();
  const worker = randomUUID();
  await ddl.query(`
    INSERT INTO netlore_jobs.job(id, kind, dedupe_key, state, attempts, finished_at, last_error_code)
    VALUES ($1, 'recover_expired_leases', 'private-job-key', 'dead', 5, '2026-12-01T10:00:00.123456Z', 'lease_expired')
  `, [job]);
  await ddl.query(`
    INSERT INTO netlore_jobs.worker_heartbeat(worker_id, started_at, last_seen_at, version)
    VALUES ($1, now() - interval '3 minutes', now() - interval '100 seconds', '0.0.0-test')
  `, [worker]);
  const snapshot = await readOperations(settings.pool, owner.session);
  expect(snapshot).toMatchObject({ queue: { dead: 1 }, workers: [{ id: worker, state: "stale" }],
    deadJobs: [{ id: job, errorCode: "lease_expired", attempts: 5 }] });
  expect(JSON.stringify(snapshot)).not.toContain("private-job-key");

  const retry = "SELECT public.retry_dead_job($1,$2,$3) AS value";
  const finished = snapshot!.deadJobs.find(({ id }) => id === job)!.finishedAt;
  expect(finished).toContain(".123456");
  expect(await command(retry, [member.session, job, finished])).toBe("denied");
  await ddl.query("UPDATE staff_mfa_proof SET method='backup' WHERE session_id=$1", [owner.session]);
  expect(await readOperations(settings.pool, owner.session)).toMatchObject({ canRetry: true });
  await ddl.query("UPDATE staff_mfa_proof SET method='totp' WHERE session_id=$1", [owner.session]);
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=now()-interval '6 minutes' WHERE session_id=$1", [owner.session]);
  expect((await readOperations(settings.pool, owner.session))?.canRetry).toBe(true);
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=now() WHERE session_id=$1", [owner.session]);
  expect(await command(retry, [owner.session, job, new Date(finished).toISOString()])).toBe("changed");
  expect((await Promise.all([1, 2].map(() => command(retry, [owner.session, job, finished])))).sort()).toEqual(["changed", "queued"]);
  const updated = await ddl.query("SELECT state,attempts,finished_at FROM netlore_jobs.job WHERE id=$1", [job]);
  expect(updated.rows).toEqual([{ state: "queued", attempts: 0, finished_at: null }]);
  expect((await ddl.query("SELECT actor_id,value FROM public.audit_event WHERE action='job.retry' AND target_id=$1", [job])).rows)
    .toEqual([{ actor_id: owner.id, value: "queued" }]);
  await expect(settings.pool.query("SELECT * FROM netlore_jobs.job")).rejects.toMatchObject({ code: "42501" });
});

test("retrying a failed monitor job still requires worker readiness, publication approval, and host cooldown", async () => {
  const resource = await readPublicResource(settings.db, "mdn-web-docs");
  if (!resource) throw new Error("Expected a published fixture.");
  const job = randomUUID();
  const worker = randomUUID();
  const { rows: [dead] } = await ddl.query(`
    INSERT INTO netlore_jobs.job(id,kind,state,attempts,dedupe_key,resource_id,resource_revision,monitor_host,payload,
        enqueued_at,finished_at,last_error_code)
    VALUES ($1,'observe_resource','dead',5,$1::uuid::text,$2,$3,$4,jsonb_build_object('resourceId',$2::uuid),
        now()-interval '1 minute',now(),'handler_failed')
    RETURNING to_jsonb(finished_at) AS finished
  `, [job, resource.id, resource.revision, resource.host]);
  const retry = "SELECT public.retry_dead_job($1,$2,$3) AS value";
  expect(await command(retry, [owner.session, job, dead.finished])).toBe("disabled");
  await ddl.query(`
    INSERT INTO netlore_jobs.worker_heartbeat(worker_id,started_at,last_seen_at,monitor_ready_at,version)
    VALUES ($1,now(),now(),now(),'0.0.0-test')
  `, [worker]);
  expect(await command(retry, [owner.session, job, dead.finished])).toBe("unapproved");
  await ddl.query(`
    INSERT INTO netlore_jobs.monitor_permission(resource_id,revision,expires_at) VALUES ($1,$2,now()+interval '1 day')
  `, [resource.id, resource.revision]);
  expect(await command(retry, [owner.session, job, dead.finished])).toBe("limited");
  const { rows: [aged] } = await ddl.query(`
    UPDATE netlore_jobs.job SET enqueued_at=now()-interval '20 minutes',finished_at=now()-interval '20 minutes'
    WHERE id=$1 RETURNING to_jsonb(finished_at) AS finished
  `, [job]);
  expect(await command(retry, [owner.session, job, aged.finished])).toBe("queued");
});

async function bookmark(actor: Actor, note: string) {
  await withOwner(settings.db,actor.id,async (tx) => {
    const link = "https://www.iana.org/domains/";
    const row = await tx.insertInto("private_url").values({ owner_id: actor.id,normalized_url: link,host: "www.iana.org" }).returning("id").executeTakeFirstOrThrow();
    await tx.insertInto("bookmark").values({ owner_id: actor.id,private_url_id: row.id,original_url: link,note }).execute();
  });
}

test("archive requires fresh MFA and deletion erases only the caller, revokes sessions, and protects the final owner", async () => {
  const archive = (actor: Actor, sender = origin) => handleAccountArchive(new Request(`${origin}/account/data/export`,{
    method: "POST",headers: { origin: sender,cookie: actor.cookie },
  }),settings);
  const erase = "SELECT public.delete_own_account($1) AS value";
  await Promise.all([bookmark(member,"owner-secret-canary"),bookmark(neighbor,"unrelated-secret-canary")]);
  expect((await listArchive(settings.pool, null, null, "unrelated-secret-canary")).items).toHaveLength(0);
  const watched = await readPublicResource(settings.db, "mdn-web-docs");
  expect(watched).toBeTruthy();
  expect(await setResourceWatch(settings.db, member.id, watched!.slug, true)).toBe(true);
  expect(await setResourceWatch(settings.db, neighbor.id, watched!.slug, true)).toBe(true);
  await ddl.query(`
    INSERT INTO public.notification(user_id, kind, resource_id, resource_revision, state, created_at, dedupe_key)
    VALUES ($1, 'availability_changed', $3, $4, 'blocked', now(), 'health:10001'),
           ($2, 'availability_changed', $3, $4, 'gone', now(), 'health:10002')
  `, [member.id, neighbor.id, watched!.id, watched!.revision]);
  expect((await archive(member)).status).toBe(403);
  expect(await command(erase,[member.session])).toBe("stale");
  await prove(member);
  expect((await archive(member,"https://other.example")).status).toBe(403);
  const result = await archive(member);
  expect(result.status).toBe(200);
  expect(result.headers.get("content-disposition")).toContain("attachment");
  expect(result.headers.get("cache-control")).toContain("no-store");
  const text = await result.text();
  expect(JSON.parse(text)).toMatchObject({ profile: { email: member.email,emailVerified: true },library: { bookmarks: [{ note: "owner-secret-canary" }] } });
  expect(JSON.parse(text)).toMatchObject({
    resourceWatches: [{ slug: watched!.slug, notifyOnChange: true }],
    notifications: [{ slug: watched!.slug, state: "blocked" }],
  });
  expect(text).not.toContain("unrelated-secret-canary");
  expect(text).not.toContain(member.cookie.split("=")[1]);
  const editorial = { schemaVersion: 1, slug: "deletion-editorial-fixture", canonicalUrl: "https://www.iana.org/fixture/", title: "Fixture public record",
    description: "A disposable fixture", categories: ["web-development"], alternatives: [],
    claims: [{ type: "Reference",value: "A published fixture claim",evidenceUrl: "https://www.iana.org/",observedAt: "2025-01-01",status: "documented" }] };
  expect(await command("SELECT public.editorial_submit($1,NULL,NULL,$2,$3) AS value",[member.session,randomUUID(),JSON.stringify(editorial)])).toBe("ok");
  const { rows: [submission] } = await ddl.query("SELECT id FROM resource_submission WHERE proposer_id=$1",[member.id]);
  expect(await command("SELECT public.editorial_review($1,$2,NULL,'approve','Reviewed fixture') AS value",[secondAdmin.session,submission.id])).toBe("published");
  expect(await command(erase,[owner.session])).toBe("last_owner");
  expect(await command(erase,[member.session])).toBe("ok");
  expect(await settings.auth.api.getSession({ headers: new Headers({ cookie: member.cookie }) })).toBeNull();
  expect((await archive(member)).status).toBe(401);
  expect(await withOwner(settings.db,member.id,(tx) => tx.selectFrom("bookmark").select("note").execute())).toEqual([]);
  expect(await withOwner(settings.db,neighbor.id,(tx) => tx.selectFrom("bookmark").select("note").execute())).toEqual([{ note: "unrelated-secret-canary" }]);
  for (const table of ["resource_watch", "notification"] as const) {
    expect(await withOwner(settings.db, member.id, (tx) => tx.selectFrom(table).select("user_id").execute())).toEqual([]);
    expect(await withOwner(settings.db, neighbor.id, (tx) => tx.selectFrom(table).select("user_id").execute())).toEqual([{ user_id: neighbor.id }]);
  }
  expect((await ddl.query("SELECT 1 FROM netlore_archive.archive_vote WHERE user_id=$1", [member.id])).rowCount).toBe(0);
  expect(await readPublicResource(settings.db,editorial.slug)).toMatchObject({ title: editorial.title });
  expect((await ddl.query("SELECT proposer_id FROM resource_submission WHERE id=$1",[submission.id])).rows[0]).toEqual({ proposer_id: null });
  expect((await ddl.query("SELECT 1 FROM account_deletion WHERE user_id=$1",[member.id])).rowCount).toBe(1);
  await expect(settings.pool.query("SELECT public.purge_account_for_release($1)",[neighbor.id])).rejects.toMatchObject({ code: "42501" });
});
