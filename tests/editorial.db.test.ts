import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAppDb, type AppDb } from "../src/db/database";
import { migrate, readMigrations } from "../src/db/migrations";
import { listDirectory, readPublicResource } from "../src/modules/directory/repository";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import type { Snapshot } from "../src/modules/editorial/input";
import { editorialQueue, editorialViewer, reviewDetail } from "../src/modules/editorial/repository";
import { loadBulkReview, reviewBulkSelection, type ManifestRow } from "../src/modules/fandoms/bulk-review";
import { bootstrapOwner } from "../src/modules/platform/access";
import { createAuth } from "../src/modules/platform/auth/auth";
import { emptyTestDatabase } from "./support/postgres";

const origin = "http://127.0.0.1:3000";
type Actor = { id: string; session: string; handle: string };
let ddl: Pool;
let runtime: Pool;
let db: AppDb;
let owner: Actor;
let editor: Actor;
let secondEditor: Actor;
let moderator: Actor;
let member: Actor;
let unverified: Actor;
let noMfa: Actor;
let auth: ReturnType<typeof createAuth>;

async function account(name: string, options: { verified?: boolean; staff?: string; mfa?: boolean } = {}) {
  const response = await auth.api.signUpEmail({ body: { email: `${name}@example.test`, name, password: "editorial-suite-fixture-pass" }, asResponse: true });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  if (!cookie) throw new Error("Expected a fixture session.");
  const active = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!active) throw new Error("Fixture session is unavailable.");
  const id = active.user.id;
  const session = active.session.id;
  const { rows: [profile] } = await ddl.query<{ handle: string }>("SELECT handle FROM app_user WHERE id=$1", [id]);
  await ddl.query("UPDATE auth_user SET email_verified=$2, two_factor_enabled=$3 WHERE id=$1", [id, !!options.verified, !!options.mfa]);
  if (options.staff === "owner") expect(await bootstrapOwner(ddl, profile.handle)).toBe("ok");
  else if (options.staff) await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES($1,$2)", [id, options.staff]);
  if (options.mfa) {
    const factor = randomUUID();
    await ddl.query("INSERT INTO auth_two_factor(id,secret,backup_codes,user_id,verified) VALUES($1,'fixture','fixture',$2,true)", [factor,id]);
    await ddl.query("INSERT INTO staff_mfa_proof(session_id,factor_id,method) VALUES($1,$2,'totp')", [session,factor]);
  }
  return { id, session, handle: profile.handle };
}

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
  const previous = (await readMigrations()).filter(({ version }) => version < "043");
  expect(previous.at(-1)?.version).toBe("042_staff_editorial_import.sql");
  const migrationClient = await ddl.connect();
  try {
    await migrationClient.query("BEGIN");
    await migrationClient.query("SET LOCAL search_path TO public, pg_catalog");
    await migrationClient.query(`CREATE TABLE public.netlore_migration (version text PRIMARY KEY,
      checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    for (const { version, sql, checksum } of previous) {
      await migrationClient.query(sql);
      await migrationClient.query("INSERT INTO public.netlore_migration(version,checksum) VALUES($1,$2)", [version, checksum]);
    }
    await migrationClient.query("COMMIT");
  } finally { migrationClient.release(true); }
  db = createAppDb(runtime);
  auth = createAuth(runtime, { origin, secret: "editorial-suite-local-fixture-secret", registrationOpen: true });
  [owner, editor, secondEditor, moderator, member, unverified, noMfa] = await Promise.all([
    account("owner", { staff: "owner", mfa: true }), account("first-admin", { staff: "admin", mfa: true }),
    account("second-admin", { staff: "admin", mfa: true }), account("moderator", { staff: "moderator", mfa: true }),
    account("member", { verified: true }), account("unverified"), account("no-mfa", { staff: "editor" }),
  ]);
  const starter = parseDirectorySeed(await readFile(new URL("../docs/directory-seed.json", import.meta.url), "utf8"), "2026-12-02");
  expect((await publishDirectorySeed(ddl, owner.handle, starter)).published).toBe(4);
  const oldPayload = record("draft-before-043");
  const earlier = await submit(editor, oldPayload);
  expect(earlier.status).toBe("ok");
  const publicBefore = await readPublicResource(db, "mdn-web-docs");
  const historyBefore = await ddl.query("SELECT id,action FROM public.audit_event ORDER BY id").then(({ rows }) => rows);
  expect(await migrate(ddl)).toEqual(["043_trusted_editorial_studio.sql", "044_editorial_publication_eligibility.sql",
    "045_publication_confirmation.sql", "046_bookmark_share_snapshots.sql", "047_worker_lifecycle.sql", "048_catalog_category_transfer.sql",
    "049_reject_unchanged_resource_edits.sql", "050_scheduled_worker.sql"]);
  expect(await readPublicResource(db, "mdn-web-docs")).toEqual(publicBefore);
  expect(await ddl.query("SELECT id,action FROM public.audit_event ORDER BY id").then(({ rows }) => rows)).toEqual(historyBefore);
  expect(await reviewDetail(runtime, editor.session, earlier.id)).toMatchObject({ canPublish: true, publicationStatus: "ok", payload: oldPayload });
  expect(await result("SELECT public.editorial_publication_policy($1)::text AS result", [owner.session])).toBe("true");
  expect(await result("SELECT public.set_editorial_publication_policy($1,false) AS result", [owner.session])).toBe("ok");
}, 20_000);

afterAll(async () => { await Promise.all([ddl?.end(), runtime?.end()]); });

async function result(query: string, params: unknown[]) {
  const { rows } = await runtime.query<{ result: string }>(query, params);
  return rows[0]?.result;
}

test("manual monitoring rechecks require owner/admin authorization, readiness, and approval and are audited once", async () => {
  const target = await readPublicResource(db, "mdn-web-docs");
  if (!target) throw new Error("Expected a published fixture resource.");
  const request = (actor: Actor) => result("SELECT public.request_resource_recheck($1,$2,$3) AS result",
    [actor.session, target.slug, target.revision]);
  expect(await request(member)).toBe("denied");
  expect(await request(noMfa)).toBe("denied");
  expect(await request(owner)).toBe("disabled");
  await ddl.query(`
    INSERT INTO netlore_jobs.worker_heartbeat(worker_id, started_at, last_seen_at, monitor_ready_at, version)
    VALUES (gen_random_uuid(), now(), now(), now(), '0-test')
  `);
  expect(await request(owner)).toBe("unapproved");
  await ddl.query("UPDATE public.staff_mfa_proof SET verified_at = now() - interval '6 minutes' WHERE session_id = $1", [owner.session]);
  expect(await request(owner)).toBe("unapproved");
  await ddl.query("UPDATE public.staff_mfa_proof SET verified_at = now() WHERE session_id = $1", [owner.session]);
  await ddl.query(`
    INSERT INTO netlore_jobs.monitor_permission(resource_id, revision, expires_at)
    VALUES ($1, $2, now() + interval '1 day')
  `, [target.id, target.revision]);
  expect((await Promise.all([request(owner), request(owner)])).sort()).toEqual(["limited", "queued"]);
  const { rows } = await ddl.query("SELECT target_id, value FROM public.audit_event WHERE action = 'resource.recheck'");
  expect(rows).toEqual([{ target_id: target.slug, value: "queued" }]);
});

function record(slug: string): Snapshot {
  return { schemaVersion: 1, slug, canonicalUrl: `https://www.iana.org/${slug}/`, title: `Title for ${slug}`,
    description: "An editorial fixture description", categories: ["web-development"],
    claims: [{ type: "Reference", value: "sourcecanary", evidenceUrl: "https://www.iana.org/domains/", observedAt: "2024-01-01", status: "documented" }],
    alternatives: [{ slug: "web-dev", reason: "A different reference" }],
  };
}

async function submit(actor: Actor, payload: Snapshot | null, target: { id: string; revision: number } | null = null, revert?: number, key = randomUUID()) {
  const status = await result("SELECT public.editorial_submit($1,$2,$3,$4,$5,$6) AS result",
    [actor.session,target?.id ?? null,target?.revision ?? null,key,payload && JSON.stringify(payload),revert ?? null]);
  const { rows: [row] } = await ddl.query<{ id: string }>("SELECT id FROM resource_submission WHERE proposer_id=$1 AND idempotency_key=$2", [actor.id,key]);
  return { status, id: row?.id };
}

function review(actor: Actor, id: string, base: number | null, decision = "approve", reason: string | null = "Checked the cited source") {
  return result("SELECT public.editorial_review($1,$2,$3,$4,$5) AS result", [actor.session,id,base,decision,reason]);
}

function feedback(actor: Actor, slug: string, action: "vote" | "report", value: number | null, details?: string) {
  return result("SELECT public.editorial_public_action($1,$2,$3,$4,$5,$6) AS result", [actor.session,slug,action,value,"incorrect_claim",details ?? ""]);
}

test("private proposals, owner scope, staff roles, self-review and idempotent submission are enforced", async () => {
  const item = record("reviewed-resource");
  expect((await submit(unverified,item)).status).toBe("verification_required");
  const key = randomUUID();
  const { id, status } = await submit(owner,item,null,undefined,key);
  expect(status).toBe("ok");
  expect(await submit(owner,item,null,undefined,key)).toEqual({ id, status: "ok" });
  expect((await submit(owner,{ ...item, title: "Different retry" },null,undefined,key)).status).toBe("conflict");
  expect(await readPublicResource(db,item.slug)).toBeNull();
  expect((await listDirectory(db,{ query: "sourcecanary" }))?.items).toEqual([]);
  expect(await editorialQueue(runtime,noMfa.session,"reviews","pending",null)).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
  expect(await editorialQueue(runtime,moderator.session,"reviews","pending",null)).toBeNull();
  expect(await reviewDetail(runtime,member.session,id)).toBeNull();
  expect(await review(member,id,null)).toBe("denied");
  expect(await review(noMfa,id,null)).toBe("denied");
  expect(await review(owner,id,null)).toBe("self_review");
  await expect(ddl.query("INSERT INTO resource_review(submission_id,reviewer_id,decision,reason) VALUES($1,$2,'approve','Self review')", [id,owner.id]))
    .rejects.toMatchObject({ code: "23514", constraint: "resource_review_no_self_review" });
  await expect(runtime.query("SELECT payload FROM resource_submission")).rejects.toMatchObject({ code: "42501" });
  expect(await review(editor,id,null,"claim")).toBe("ok");
  expect(await review(secondEditor,id,null)).toBe("assigned");
  expect(await reviewDetail(runtime,editor.session,id)).toMatchObject({ assignedToMe: true, payload: item, base: null });
  expect(await review(editor,id,null)).toBe("published");
  const resource = await readPublicResource(db,item.slug);
  expect(resource).toMatchObject({ title: item.title, revision: 1, categories: [{ slug: "web-development" }],
    claims: [{ value: "sourcecanary" }], alternatives: [{ slug: "web-dev" }], history: [{ revision: 1 }] });
  expect((await listDirectory(db,{ query: "sourcecanary" }))?.items.map((row) => row.slug)).toEqual([item.slug]);
});

test("stale approvals cannot overwrite newer data and a revert creates a new reviewed revision", async () => {
  const first = (await readPublicResource(db,"reviewed-resource"))!;
  const data = record(first.slug);
  const { id: edit } = await submit(owner,{ ...data, title: "First edit" },first);
  const { id: stale } = await submit(member,{ ...data, title: "Stale edit" },first);
  expect(await review(editor,edit,1)).toBe("published");
  expect(await review(secondEditor,stale,1)).toBe("conflict");
  expect(await readPublicResource(db,first.slug)).toMatchObject({ title: "First edit", revision: 2 });
  const current = (await readPublicResource(db,first.slug))!;
  const { id: reverse, status } = await submit(owner,null,current,1);
  expect(status).toBe("ok");
  expect(await review(editor,reverse,2)).toBe("second_required");
  expect(await readPublicResource(db,first.slug)).toMatchObject({ title: "First edit", revision: 2 });
  expect(await review(editor,reverse,2)).toBe("already_reviewed");
  expect(await review(secondEditor,reverse,2)).toBe("published");
  expect(await readPublicResource(db,first.slug)).toMatchObject({ title: data.title, revision: 3,
    history: [{ revision: 3, summary: "Reverted to revision 1" }, { revision: 2 }, { revision: 1 }] });
  const { rows: [row] } = await ddl.query("SELECT value FROM audit_event WHERE action='resource.publish' AND target_id=$1 ORDER BY id DESC LIMIT 1", [first.slug]);
  expect(row.value).toBe("reverted");
});

test("a failed publication rolls review, audit, resource, and relation writes back", async () => {
  const broken = record("rollback-resource");
  broken.claims[0].value = "force fixture rollback";
  const { id } = await submit(member,broken);
  await ddl.query(`CREATE FUNCTION public.test_fail_claim() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.value = 'force fixture rollback' THEN RAISE EXCEPTION 'Test rollback'; END IF; RETURN NEW; END; $$;
    CREATE TRIGGER test_fail_claim BEFORE INSERT ON public.resource_claim FOR EACH ROW EXECUTE FUNCTION public.test_fail_claim();`);
  await expect(review(editor,id,null)).rejects.toMatchObject({ code: "P0001" });
  expect(await reviewDetail(runtime,editor.session,id)).toMatchObject({ state: "pending", decisions: [] });
  expect(await readPublicResource(db,broken.slug)).toBeNull();
  expect((await ddl.query("SELECT 1 FROM resource WHERE slug=$1", [broken.slug])).rowCount).toBe(0);
  expect((await ddl.query("SELECT 1 FROM audit_event WHERE target_id IN ($1,$2)", [id,broken.slug])).rowCount).toBe(0);
  expect(await review(secondEditor,id,null,"reject")).toBe("ok");
  expect((await editorialQueue(runtime,editor.session,"reviews","rejected",null))?.map((row) => row.id)).toContain(id);
});

test("concurrent votes keep one row per verified voter and reports stay private and scoped", async () => {
  const slug = "web-dev";
  expect(await feedback(unverified,slug,"vote",1)).toBe("verification_required");
  expect(await feedback(member,"not-a-published-slug","vote",1)).toBe("not_found");
  const votes = await Promise.all(Array.from({ length: 12 }, (_, index) => feedback(member,slug,"vote",index % 2 ? 1 : -1)));
  expect(votes.every((value) => value === "ok")).toBe(true);
  const resource = (await readPublicResource(db,slug))!;
  const { rows: [vote] } = await ddl.query("SELECT count(*)::int AS count, sum(value)::int AS score FROM resource_vote WHERE resource_id=$1", [resource.id]);
  expect(vote.count).toBe(1);
  expect(Math.abs(vote.score)).toBe(1);
  expect(resource.communityScore).toBe(vote.score);
  expect(await editorialViewer(runtime,member.session,slug)).toMatchObject({ vote: vote.score, verified: true });
  expect(await editorialViewer(runtime,unverified.session,slug)).toMatchObject({ vote: 0, verified: false });
  expect(await feedback(member,slug,"vote",0)).toBe("ok");
  expect((await readPublicResource(db,slug))?.communityScore).toBe(0);
  expect(await feedback(unverified,slug,"report",null,"moderatorsonlycanary")).toBe("ok");
  expect((await listDirectory(db,{ query: "moderatorsonlycanary" }))?.items).toEqual([]);
  expect(await editorialQueue(runtime,noMfa.session,"reports","open",null)).toBeNull();
  const [report] = (await editorialQueue(runtime,moderator.session,"reports","open",null))!;
  expect(report).toMatchObject({ slug, details: "moderatorsonlycanary" });
  expect(await result("SELECT public.editorial_report_review($1,$2,'resolved') AS result", [moderator.session,report.id])).toBe("ok");
  expect((await editorialQueue(runtime,moderator.session,"reports","resolved",null))?.map(({ id }) => id)).toContain(report.id);
  const reportAttempts = await Promise.all(Array.from({ length: 5 }, () => feedback(unverified,slug,"report",null,"rate fixture")));
  expect(reportAttempts.filter((value) => value === "ok")).toHaveLength(1);
  expect(reportAttempts.filter((value) => value === "duplicate")).toHaveLength(3);
  expect(reportAttempts.filter((value) => value === "rate_limited")).toHaveLength(1);
  await expect(runtime.query("SELECT user_id FROM resource_vote")).rejects.toMatchObject({ code: "42501" });
});

test("Trusted Owners and Admins can reject their unchanged edits, including stale copies, with an audit reason", async () => {
  const admin = await account("cleanup-admin", { staff: "admin" });
  const author = await account("cleanup-owner");
  await ddl.query("INSERT INTO public.role_assignment(user_id,role) VALUES ($1,'owner')", [author.id]);
  const policy = (enabled: boolean) => result("SELECT public.set_editorial_publication_policy($1,$2) AS result", [owner.session, enabled]);
  const snapshot = record("duplicate-cleanup");
  const initial = await submit(admin, snapshot);
  expect(await review(owner, initial.id, null)).toBe("published");
  const base = (await readPublicResource(db, snapshot.slug))!;
  const duplicate = await submit(admin, snapshot, base);
  const other = await submit(author, snapshot, base);
  const changed = await submit(author, { ...snapshot, title: "Updated title" }, base);
  expect(await review(admin, duplicate.id, 1, "reject")).toBe("self_review");
  expect(await policy(true)).toBe("ok");
  try {
    expect(await review(author, changed.id, 1, "reject")).toBe("self_review");
    await expect(ddl.query("INSERT INTO resource_review(submission_id,reviewer_id,decision,reason) VALUES($1,$2,'reject','Changed')",
      [changed.id, author.id])).rejects.toMatchObject({ code: "23514", constraint: "resource_review_no_self_review" });
    expect(await review(admin, duplicate.id, 1, "claim")).toBe("self_review");
    expect(await review(editor, duplicate.id, 1, "claim")).toBe("ok");
    expect(await review(admin, duplicate.id, 1, "reject")).toBe("self_review");
    expect(await review(editor, duplicate.id, 1, "release")).toBe("ok");
    expect(await reviewDetail(runtime, admin.session, duplicate.id)).toMatchObject({ canRejectUnchanged: true, canReview: false });
    expect(await review(admin, duplicate.id, 1, "reject", " ")).toBe("reason_required");
    expect(await review(admin, duplicate.id, 2, "reject")).toBe("conflict");
    expect(await review(admin, duplicate.id, 1, "reject", "Accidental copy")).toBe("ok");
    expect(await reviewDetail(runtime, admin.session, duplicate.id)).toMatchObject({ state: "rejected", canRejectUnchanged: false,
      decisions: [{ decision: "reject", reason: "Accidental copy" }] });
    expect((await ddl.query("SELECT value FROM audit_event WHERE action='resource.review' AND target_id=$1 AND actor_id=$2",
      [duplicate.id, admin.id])).rows).toEqual([{ value: "reject" }]);
    expect(await review(author, changed.id, 1)).toBe("published");
    expect(await reviewDetail(runtime, author.session, other.id)).toMatchObject({ canRejectUnchanged: true, canPublish: false });
    expect(await review(author, other.id, 1, "reject")).toBe("ok");
    expect(await readPublicResource(db, snapshot.slug)).toMatchObject({ revision: 2, title: "Updated title" });
  } finally { expect(await policy(false)).toBe("ok"); }
});

test("trusted publishing is owner-controlled and retains sensitive Resource review", async () => {
  const policyEnables = async () => (await ddl.query("SELECT 1 FROM public.audit_event WHERE action='editorial.policy' AND value='true'")).rows.length;
  const before = await policyEnables();
  const admin = await account("trusted-publisher", { staff: "admin" });
  const draftOwner = await account("second-owner");
  await ddl.query("INSERT INTO public.role_assignment(user_id,role) VALUES ($1,'owner')", [draftOwner.id]);
  const policy = (actor: Actor, enabled: boolean) =>
    result("SELECT public.set_editorial_publication_policy($1,$2) AS result", [actor.session, enabled]);
  expect(await policy(admin, true)).toBe("denied");
  expect(await policy(owner, true)).toBe("ok");
  try {
    for (const [actor, slug] of [[draftOwner, "trusted-owner-draft"], [admin, "trusted-admin-draft"]] as const) {
      const { id } = await submit(actor, record(slug));
      expect(await reviewDetail(runtime, actor.session, id)).toMatchObject({ canPublish: true, canReview: false, publicationStatus: "ok" });
      expect(await review(member, id, null)).toBe("denied");
      expect(await review(noMfa, id, null)).toBe("denied");
      expect(await review(actor, id, null, "reject")).toBe("self_review");
      expect(await review(editor, id, null, "reject", " \n ")).toBe("reason_required");
      const note = actor === admin ? "Internal source check" : null;
      expect(await review(actor, id, null, "approve", note)).toBe("published");
      const audit = await ddl.query("SELECT publication_reason,editorial_note FROM public.audit_event WHERE action='resource.publish' AND target_id=$1", [slug]);
      expect(audit.rows).toEqual([{ publication_reason: "Initial publication by authorized staff.", editorial_note: note }]);
      expect((await reviewDetail(runtime, actor.session, id))?.decisions[0]?.reason).toBe(note ?? "Initial publication by authorized staff.");
      expect(await readPublicResource(db, slug)).toMatchObject({ revision: 1 });
      const base = (await readPublicResource(db, slug))!;
      const { id: risky } = await submit(actor, { ...record(slug), canonicalUrl: "https://www.iana.org/new-" + slug }, base);
      expect(await reviewDetail(runtime, actor.session, risky)).toMatchObject({ highRisk: true, publicationStatus: "self_review" });
      expect(await result("SELECT public.editorial_studio_resource_check($1,$2) AS result", [actor.session, risky])).toBe("individual_review");
      expect(await review(actor, risky, 1)).toBe("self_review");
      expect(await review(editor, risky, 1, "approve", null)).toBe("reason_required");
    }
    const payload = record("first-alternative");
    const initial = await submit(draftOwner, { ...payload, alternatives: [] });
    expect(await review(draftOwner, initial.id, null, "approve", null)).toBe("published");
    const resource = await readPublicResource(db, payload.slug);
    const revision = await submit(draftOwner, payload, resource!);
    const row: ManifestRow = { module: "alternatives", slug: payload.slug, title: payload.title,
      id: "alternatives/" + payload.slug, state: "draft", href: "/admin/reviews/" + revision.id };
    const detail = await reviewDetail(runtime, draftOwner.session, revision.id);
    expect(detail).toMatchObject({ reasonRequired: false, baseRevision: 1, canPublish: true });
    expect(await loadBulkReview(runtime, draftOwner.session, row)).toMatchObject({ eligible: true, reasonRequired: false });
    expect(await review(draftOwner, revision.id, 1, "approve", null)).toBe("reason_required");
    expect(await reviewBulkSelection(runtime, draftOwner.session, [row], [row.id + "|" + revision.id], ""))
      .toMatchObject([{ status: "published" }]);
    expect((await reviewDetail(runtime, draftOwner.session, revision.id))?.decisions[0]?.reason)
      .toBe("First publication of resource alternatives by authorized staff.");
    const { id } = await submit(admin, record("revoked-admin-draft"));
    await ddl.query("DELETE FROM public.role_assignment WHERE user_id=$1 AND role='admin'", [admin.id]);
    expect(await review(admin, id, null)).toBe("denied");
    expect(await readPublicResource(db, "revoked-admin-draft")).toBeNull();
    expect(await policyEnables()).toBe(before + 1);
  } finally { expect(await policy(owner, false)).toBe("ok"); }
});
