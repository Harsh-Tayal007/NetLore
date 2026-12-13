import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAppDb, type AppDb } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { applicationsOpen, contributorPrivate, contributorQueue, listPublicContributors, readPublicContributor } from "../src/modules/contributors/repository";
import { contributionWindow } from "../src/modules/contributors/contribution-window";
import { listDirectory, listDirectoryPaths, readPublicResource } from "../src/modules/directory/repository";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { bootstrapOwner, platformContext } from "../src/modules/platform/access";
import { createAuth } from "../src/modules/platform/auth/auth";
import { emptyTestDatabase } from "./support/postgres";

type Actor = { id: string; session: string; handle: string };
const origin = "http://127.0.0.1:3000";
let ddl: Pool;
let runtime: Pool;
let db: AppDb;
let auth: ReturnType<typeof createAuth>;
let owner: Actor;
let admin: Actor;
let editor: Actor;
let moderator: Actor;
let member: Actor;
let applicant: Actor;
let other: Actor;

async function proof(actor: Actor) {
  await ddl.query("UPDATE auth_user SET two_factor_enabled=true WHERE id=$1",[actor.id]);
  const factor = randomUUID();
  await ddl.query("INSERT INTO auth_two_factor(id,secret,backup_codes,user_id,verified) VALUES($1,'fixture','fixture',$2,true)",[factor,actor.id]);
  await ddl.query("INSERT INTO staff_mfa_proof(session_id,factor_id,method) VALUES($1,$2,'totp')",[actor.session,factor]);
}

async function account(name: string, role?: string) {
  const response = await auth.api.signUpEmail({ body: { email: `${name}@example.test`, name, password: "contributors-suite-fixture-pass" }, asResponse: true });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="))?.split(";")[0];
  if (!cookie) throw new Error("Expected fixture session.");
  const active = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!active) throw new Error("Fixture session unavailable.");
  const { rows: [profile] } = await ddl.query<{ handle: string }>("SELECT handle FROM app_user WHERE id=$1", [active.user.id]);
  const actor = { id: active.user.id, session: active.session.id, handle: profile.handle };
  if (role === "owner") expect(await bootstrapOwner(ddl, actor.handle)).toBe("ok");
  else if (role) await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES($1,$2)",[actor.id,role]);
  if (role) await proof(actor);
  return actor;
}

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
  expect(await migrate(ddl)).toContain("010_contributors.sql");
  db = createAppDb(runtime);
  auth = createAuth(runtime, { origin, secret: "contributor-integration-local-secret", registrationOpen: true });
  [owner, admin, editor, moderator, member, applicant, other] = await Promise.all([
    account("contributor-owner","owner"), account("contributor-admin","admin"), account("editor","editor"),
    account("moderator","moderator"), account("invited-member"), account("applicant"), account("other-member"),
  ]);
  const manifest = await readFile(new URL("../docs/directory-seed.json",import.meta.url),"utf8");
  expect((await publishDirectorySeed(ddl,owner.handle,parseDirectorySeed(manifest,"2026-12-02"))).published).toBe(4);
}, 20_000);

afterAll(async () => { await Promise.all([ddl?.end(),runtime?.end()]); });

async function result(sql: string, params: unknown[]) {
  const { rows: [row] } = await runtime.query<{ result: string }>(sql,params);
  return row.result;
}

function memberAction(actor: Actor, action: string, id: string | null = null, data: unknown = null) {
  return result("SELECT public.contributor_member($1,$2,$3,$4) AS result",[actor.session,action,id,JSON.stringify(data)]);
}
function staffAction(actor: Actor, action: string, id: string | null = null, data: unknown = null) {
  return result("SELECT public.contributor_staff($1,$2,$3,$4) AS result",[actor.session,action,id,JSON.stringify(data)]);
}

test("invitations are scoped to the intended account, expire, revoke and accept once", async () => {
  expect(await staffAction(editor,"invite",null,{ handle: member.handle })).toBe("denied");
  expect(await staffAction(owner,"invite",null,{ handle: owner.handle })).toBe("self_review");
  await ddl.query("UPDATE staff_mfa_proof SET verified_at=now()-interval '6 minutes' WHERE session_id=$1",[admin.session]);
  expect(await staffAction(admin,"invite",null,{ handle: member.handle })).toBe("ok");
  expect(await staffAction(admin,"invite",null,{ handle: member.handle })).toBe("unchanged");
  const invitation = (await contributorPrivate(runtime,member.session,"account"))!.invites[0];
  expect((await contributorPrivate(runtime,other.session,"account"))?.invites).toEqual([]);
  expect(await memberAction(other,"accept",invitation.id)).toBe("not_found");
  expect((await Promise.all([memberAction(member,"accept",invitation.id),memberAction(member,"accept",invitation.id)])).sort()).toEqual(["ok","unchanged"]);
  expect(await platformContext(runtime,member.session)).toMatchObject({ staff_role: "editor", mfa_method: null });
  expect(await contributorQueue(runtime,member.session,"invites",null)).toBeNull();
  expect(await staffAction(owner,"invite",null,{ handle: other.handle })).toBe("ok");
  const expired = (await contributorPrivate(runtime,other.session,"account"))!.invites[0];
  await ddl.query("UPDATE contributor_invite SET created_at=now()-interval '8 days',expires_at=now()-interval '1 day' WHERE id=$1",[expired.id]);
  expect(await memberAction(other,"accept",expired.id)).toBe("conflict");
  expect(await staffAction(owner,"invite",null,{ handle: other.handle })).toBe("ok");
  const revoked = (await contributorPrivate(runtime,other.session,"account"))!.invites[0];
  expect(await staffAction(owner,"revoke_invite",revoked.id)).toBe("ok");
  expect(await memberAction(other,"accept",revoked.id)).toBe("conflict");
});

test("applications default closed, remain private, and independent approval offers an invitation", async () => {
  const body = { motivation: "Private application canary", expertise: "Editorial reference review", links: ["https://www.iana.org/domains/"] };
  expect(await applicationsOpen(runtime)).toBe(false);
  expect(await memberAction(applicant,"apply",null,body)).toBe("closed");
  expect(await staffAction(admin,"flag",null,{ enabled: "true" })).toBe("denied");
  expect(await staffAction(owner,"flag",null,{ enabled: "true" })).toBe("ok");
  expect(await memberAction(applicant,"apply",null,body)).toBe("ok");
  expect(await memberAction(applicant,"apply",null,body)).toBe("unchanged");
  expect(await contributorQueue(runtime,editor.session,"applications",null)).toBeNull();
  expect(await contributorQueue(runtime,moderator.session,"applications",null)).toBeNull();
  const application = (await contributorQueue(runtime,admin.session,"applications",null))![0];
  expect(application.motivation).toBe(body.motivation);
  const review = { decision: "approved", reason: "Private review reason" };
  await ddl.query("INSERT INTO role_assignment(user_id,role) VALUES($1,'admin')",[applicant.id]);
  await proof(applicant);
  expect(await staffAction(applicant,"application",application.id,review)).toBe("self_review");
  await expect(ddl.query("UPDATE contributor_application SET reviewer_id=user_id WHERE id=$1",[application.id])).rejects.toMatchObject({ code: "23514" });
  await ddl.query("DELETE FROM role_assignment WHERE user_id=$1 AND role='admin'",[applicant.id]);
  expect(await staffAction(admin,"application",application.id,review)).toBe("ok");
  const own = await contributorPrivate(runtime,applicant.session,"account");
  expect(own).toMatchObject({ application: "approved" });
  expect(JSON.stringify(own)).not.toContain(review.reason);
  expect((await contributorPrivate(runtime,other.session,"account"))?.application).toBeNull();
  expect(await platformContext(runtime,applicant.session)).toMatchObject({ staff_role: "member" });
  expect(await memberAction(applicant,"accept",own!.invites[0].id)).toBe("ok");
  expect(await platformContext(runtime,applicant.session)).toMatchObject({ staff_role: "editor" });
  expect(await staffAction(owner,"flag",null,{ enabled: "false" })).toBe("ok");
});

test("accepted publication awards credits atomically; profile opt-out and revocation remove public attribution", async () => {
  const payload = { schemaVersion: 1, slug: "credited-reference", title: "Credited reference", description: "A disposable fixture reference",
    canonicalUrl: "https://www.iana.org/domains/", categories: ["web-development"], alternatives: [],
    claims: [{ type: "Reference", value: "Fixture evidence", evidenceUrl: "https://www.iana.org/domains/", observedAt: "2025-01-01", status: "documented" }],
  };
  expect(await memberAction(owner,"profile",null,{ visibility: "public", bio: "Contributor bio" })).toBe("ok");
  expect(await memberAction(admin,"profile",null,{ visibility: "public", bio: "Reviewer bio" })).toBe("ok");
  const publicProfile = await readPublicContributor(db,owner.handle);
  expect(Object.keys(publicProfile!).sort()).toEqual(["bio","credits","displayName","handle","reviews","submissions","total"]);
  expect(publicProfile).toMatchObject({ total: 0, bio: "Contributor bio" });
  expect((await listPublicContributors(db)).rows).toEqual([]);
  expect(await result("SELECT public.editorial_submit($1,NULL,NULL,$2,$3) AS result",[owner.session,randomUUID(),JSON.stringify(payload)])).toBe("ok");
  const { rows: [proposal] } = await ddl.query<{ id: string }>("SELECT id FROM resource_submission WHERE payload->>'slug'=$1",[payload.slug]);
  expect(await readPublicResource(db,payload.slug)).toBeNull();
  const approve = (actor: Actor) => result("SELECT public.editorial_review($1,$2,NULL,'approve','Sources checked') AS result",[actor.session,proposal.id]);
  expect(await approve(editor)).toBe("denied");
  expect(await readPublicResource(db,payload.slug)).toBeNull();
  expect(await approve(admin)).toBe("published");
  expect(await readPublicContributor(db,owner.handle)).toMatchObject({ total: 1, submissions: 1, reviews: 0 });
  expect(await readPublicContributor(db,admin.handle)).toMatchObject({ total: 1, submissions: 0, reviews: 1 });
  const credited = (await readPublicContributor(db, owner.handle))!.credits[0].awardedAt;
  const date = credited.toISOString().slice(0, 10);
  const { from, through } = contributionWindow("12", credited);
  const window = { from, through };
  expect(await readPublicContributor(db, owner.handle, window)).toMatchObject({ activity: [{ day: date, count: 1 }] });
  expect(await readPublicContributor(db, admin.handle, window)).toMatchObject({ activity: [{ day: date, count: 1 }] });
  expect(await readPublicContributor(db, owner.handle, { from: through, through: "9999-12-31" })).toMatchObject({ activity: [] });
  expect((await readPublicResource(db,payload.slug))?.credits.map(({ type }) => type).sort()).toEqual(["review","submission"]);
  await expect(runtime.query("SELECT user_id FROM resource_credit")).rejects.toMatchObject({ code: "42501" });
  expect(await memberAction(owner,"profile",null,{ visibility: "private", bio: "Private profile canary" })).toBe("ok");
  expect(await readPublicContributor(db,owner.handle)).toBeNull();
  expect(await readPublicContributor(db, owner.handle, window)).toBeNull();
  expect((await listPublicContributors(db)).rows.map(({ handle }) => handle)).toEqual([admin.handle]);
  expect(await listDirectoryPaths(db)).not.toContain(`/u/${owner.handle}`);
  expect(await listDirectoryPaths(db)).toContain(`/u/${admin.handle}`);
  const credit = (await contributorQueue(runtime,admin.session,"credits",null))!.find(({ type }) => type === "review")!;
  expect(await staffAction(editor,"revoke_credit",credit.id)).toBe("denied");
  expect(await staffAction(owner,"revoke_credit",credit.id)).toBe("ok");
  expect((await readPublicContributor(db,admin.handle))?.total).toBe(0);
  expect(await readPublicContributor(db, admin.handle, window)).toMatchObject({ activity: [] });
  expect((await readPublicResource(db,payload.slug))?.credits).toEqual([]);
  expect((await ddl.query("SELECT 1 FROM audit_event WHERE action='contributor.credit' AND target_id=$1",[credit.id])).rowCount).toBe(1);
  expect(await memberAction(owner,"profile",null,{ visibility: "public", bio: "Contributor bio" })).toBe("ok");
  await ddl.query("UPDATE resource SET state='unpublished' WHERE slug=$1",[payload.slug]);
  expect(await readPublicContributor(db,owner.handle)).toMatchObject({ total: 0, credits: [] });
  expect(await readPublicContributor(db, owner.handle, window)).toMatchObject({ activity: [] });
  expect(await readPublicResource(db,payload.slug)).toBeNull();
});

test("suggestions and responses are scoped to their author and authorized moderators", async () => {
  await expect(runtime.query("SELECT body FROM suggestion")).rejects.toMatchObject({ code: "42501" });
  expect(await memberAction(member,"suggest",null,{ title: "Private suggestion", body: "suggestioncanary" })).toBe("ok");
  expect(await contributorPrivate(runtime,other.session,"suggestions")).toEqual([]);
  expect(await contributorQueue(runtime,editor.session,"suggestions",null)).toBeNull();
  const suggestion = (await contributorQueue(runtime,moderator.session,"suggestions",null))![0];
  expect(await staffAction(editor,"respond",suggestion.id,{ response: "Editor response" })).toBe("denied");
  expect(await staffAction(moderator,"respond",suggestion.id,{ response: "Private reply" })).toBe("ok");
  expect(await contributorPrivate(runtime,member.session,"suggestions")).toMatchObject([{ state: "reviewed", response: "Private reply" }]);
  expect((await listDirectory(db,{ query: "suggestioncanary" }))?.items).toEqual([]);
});
