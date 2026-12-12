import { getMigrations } from "better-auth/db/migration";
import { readdir } from "node:fs/promises";
import { symmetricDecrypt } from "better-auth/crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "../src/db/migrations";
import { createAppDb } from "../src/db/database";
import { bootstrapOwner, changePlatform, platformContext, platformSnapshot } from "../src/modules/platform/access";
import { readAccount } from "../src/modules/platform/auth/account";
import { createAuth } from "../src/modules/platform/auth/auth";
import { runtimeRole } from "../src/modules/platform/auth/config";
import { handleAuthPost } from "../src/modules/platform/auth/requests";
import { databaseReady, healthResponse } from "../src/modules/platform/health";
import { emptyTestDatabase } from "./support/postgres";

const origin = "http://127.0.0.1:3000";
const settings = { origin, registrationOpen: true, recoveryEnabled: true, verificationEnabled: true, rateSecret: "test-rate-limit-secret" };
const mail: { email: string; link: string }[] = [];
const authConfig = {
  origin,
  secret: "disposable-integration-test-only-secret",
  registrationOpen: true,
  sendReset: async (message: (typeof mail)[number]) => { mail.push(message); },
};
const alice = { email: "alice@example.com", name: "Alice", password: "alice-local-fixture-password" };
const bob = { email: "bob@example.com", name: "Bob", password: "bob-local-fixture-password" };

let ddl: Pool;
let runtime: Pool;
let auth: ReturnType<typeof createAuth>;
let db: ReturnType<typeof createAppDb>;
let aliceCookie: string;
let bobCookie: string;

function post(
  path: string,
  input: unknown,
  cookie = "",
  sender = origin,
  options = settings,
) {
  return handleAuthPost(new Request(`${origin}/api/auth/${path}`, {
    method: "POST",
    headers: { Origin: sender, Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }), auth, { ...options, pool: runtime });
}

function sessionCookie(response: Response) {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("netlore.session_token="));
  if (!cookie) throw new Error("Authentication did not issue a session cookie.");
  expect(cookie.includes("HttpOnly")).toBe(true);
  expect(cookie.includes("SameSite=Lax")).toBe(true);
  return cookie.split(";")[0];
}

function session(cookie: string) {
  return readAccount(auth, db, new Headers({ Cookie: cookie }));
}

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
  const migrations = (await readdir(new URL("../migrations/", import.meta.url))).filter((name) => name.endsWith(".sql")).sort();
  const results = await Promise.all([migrate(ddl), migrate(ddl)]);
  expect(results.sort((first, second) => first.length - second.length)).toEqual([[], migrations]);
  expect(await migrate(ddl)).toEqual([]);
  auth = createAuth(runtime, authConfig);
  db = createAppDb(runtime);
}, 20_000);

afterAll(async () => {
  await Promise.all([ddl?.end(), runtime?.end()]);
});

test("migrations match Better Auth and the runtime role has limited privileges", async () => {
  const schemaAuth = createAuth(ddl, authConfig);
  const schema = await getMigrations(schemaAuth.options);
  expect(schema.toBeCreated).toEqual([]);
  expect(schema.toBeAdded).toEqual([]);
  const { rows: [role] } = await runtime.query(`
    SELECT current_user AS role, rolsuper AS super, rolbypassrls AS bypass,
      has_schema_privilege(current_user, 'public', 'CREATE') AS can_create,
      pg_has_role(current_user, 'netlore_migrator', 'MEMBER') AS can_migrate,
      has_table_privilege(current_user, 'public.app_user', 'INSERT') AS can_insert_profile,
      has_table_privilege(current_user, 'public.netlore_migration', 'SELECT') AS can_read_ledger
    FROM pg_roles WHERE rolname = current_user
  `);
  expect(role).toEqual({
    role: runtimeRole, super: false, bypass: false, can_create: false,
    can_migrate: false, can_insert_profile: false, can_read_ledger: false,
  });
});

test("signup provisions distinct private profiles and RLS denies other or missing owners", async () => {
  const responses = await Promise.all([post("sign-up/email", alice), post("sign-up/email", bob)]);
  for (const response of responses) {
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true });
  }
  aliceCookie = sessionCookie(responses[0]);
  bobCookie = sessionCookie(responses[1]);
  const own = await session(aliceCookie);
  const other = await session(bobCookie);
  expect(own).toEqual({ displayName: "Alice", handle: expect.stringMatching(/^user_[0-9a-f]{24}$/), visibility: "private" });
  expect(other?.displayName).toBe("Bob");
  expect(other?.handle).not.toBe(own?.handle);
  expect(await session("")).toBeNull();

  const aliceSession = await auth.api.getSession({ headers: new Headers({ Cookie: aliceCookie }) });
  const bobSession = await auth.api.getSession({ headers: new Headers({ Cookie: bobCookie }) });
  if (!aliceSession || !bobSession || !own) throw new Error("Expected usable local sessions and profile.");
  const client = await runtime.connect();
  try {
    expect((await client.query("SELECT id FROM app_user")).rowCount).toBe(0);
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [aliceSession.user.id]);
    expect((await client.query("SELECT id FROM app_user WHERE id = $1", [bobSession.user.id])).rowCount).toBe(0);
    expect((await client.query("SELECT id FROM app_user")).rowCount).toBe(1);
    await client.query("COMMIT");
    expect((await client.query("SELECT id FROM app_user")).rowCount).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
  await expect(ddl.query(
    "INSERT INTO app_user (id, handle, display_name) VALUES ($1, $2, 'Duplicate')",
    ["absent-id", own.handle.toUpperCase()],
  )).rejects.toMatchObject({ code: "23505", constraint: "app_user_handle_key" });
  expect((await post("sign-up/email", { ...alice, email: alice.email.toUpperCase() })).ok).toBe(false);
});

test("invalid credentials stay generic and sign-out revokes the database session", async () => {
  const invalid = await post("sign-in/email", { email: alice.email, password: "incorrect-password" });
  expect(invalid.status).toBe(401);
  expect(await invalid.json()).toEqual({
    code: "AUTH_REJECTED", message: "The authentication request was rejected.", requestId: expect.any(String),
  });
  const signedIn = await post("sign-in/email", { email: alice.email, password: alice.password });
  expect(signedIn.status).toBe(200);
  expect(await signedIn.json()).toEqual({ ok: true });
  const cookie = sessionCookie(signedIn);
  expect((await session(cookie))?.displayName).toBe("Alice");
  expect((await post("sign-out", {}, cookie)).status).toBe(200);
  expect(await session(cookie)).toBeNull();
});

test("recovery is generic, uses a one-time link, and revokes older sessions", async () => {
  const missing = await post("request-password-reset", { email: "unknown@example.com" });
  const found = await post("request-password-reset", { email: bob.email });
  expect(missing.status).toBe(200);
  expect(found.status).toBe(200);
  expect(await missing.json()).toEqual(await found.json());
  expect(mail.length).toBe(1);
  expect(mail[0].email).toBe(bob.email);
  const link = new URL(mail[0].link);
  expect([link.origin, link.pathname, link.search]).toEqual([origin, "/reset-password", ""]);
  const token = new URLSearchParams(link.hash.slice(1)).get("token");
  if (!token) throw new Error("Expected a recovery token in the URL fragment.");
  expect((await ddl.query("SELECT 1 FROM auth_verification WHERE identifier LIKE $1", [`%${token}%`])).rowCount).toBe(0);
  const replacement = "a-different-local-password";
  expect((await post("reset-password", { newPassword: replacement, token })).status).toBe(200);
  expect((await post("reset-password", { newPassword: replacement, token })).ok).toBe(false);
  expect(await session(bobCookie)).toBeNull();
  expect((await post("sign-in/email", { email: bob.email, password: bob.password })).status).toBe(401);
  expect((await post("sign-in/email", { email: bob.email, password: replacement })).status).toBe(200);
});

test("request limits, exact origin, and endpoint policies fail closed", async () => {
  expect((await post("sign-out", {}, aliceCookie, "https://other.example")).status).toBe(403);
  expect((await post("sign-out", {}, aliceCookie, "")).status).toBe(403);
  expect((await session(aliceCookie))?.displayName).toBe("Alice");
  expect((await post("update-user", { name: "Other" }, aliceCookie)).status).toBe(404);
  expect((await post("sign-up/email", alice, "", origin, { ...settings, registrationOpen: false })).status).toBe(403);
  expect((await post("request-password-reset", { email: bob.email }, "", origin, { ...settings, recoveryEnabled: false })).status).toBe(403);
  expect((await post("sign-in/email", "x".repeat(9000))).status).toBe(413);
  expect((await post("sign-up/email", { ...alice, role: "owner" })).status).toBe(422);
});

async function active(cookie: string) {
  const signedIn = await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) });
  if (!signedIn) throw new Error("Expected a valid session.");
  return signedIn;
}

function challengeCookie(response: Response) {
  const result = response.headers.getSetCookie().find((cookie) => cookie.startsWith("netlore.two_factor="));
  if (!result) throw new Error("Expected a signed second-factor challenge.");
  return result.split(";")[0];
}

async function totp(userId: string) {
  const { rows: [device] } = await ddl.query<{ secret: string }>(
    "SELECT secret FROM auth_two_factor WHERE user_id = $1", [userId],
  );
  const secret = await symmetricDecrypt({ key: (await auth.$context).secretConfig, data: device.secret });
  return auth.api.generateTOTP({ body: { secret } });
}

async function enroll(cookie: string, password: string) {
  const original = await active(cookie);
  const started = await post("two-factor/enable", { password }, cookie);
  expect(started.status).toBe(200);
  const setup = await started.json();
  expect(new URL(setup.totpURI).protocol).toBe("otpauth:");
  expect(setup.backupCodes.length).toBeGreaterThan(0);
  expect((await platformContext(runtime, original.session.id))?.mfa_method).toBeNull();
  const response = await post("two-factor/verify-totp", await totp(original.user.id), cookie);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  const verified = await active(sessionCookie(response));
  expect(verified.session.id).not.toBe(original.session.id);
  expect((await platformContext(runtime, verified.session.id))?.mfa_method).toBe("totp");
  return { verified, backupCode: setup.backupCodes[0] as string };
}

test("staff authority follows the active session and current database role", async () => {
  const owner = await active(aliceCookie);
  const ownerProfile = await session(aliceCookie);
  if (!ownerProfile) throw new Error("Expected an owner profile.");
  const boot = await Promise.all([bootstrapOwner(ddl, ownerProfile.handle), bootstrapOwner(ddl, ownerProfile.handle)]);
  expect(boot.sort()).toEqual(["already_bootstrapped", "ok"]);
  await expect(bootstrapOwner(runtime, ownerProfile.handle)).rejects.toMatchObject({ code: "42501" });
  expect(await platformSnapshot(runtime, owner.session.id)).toHaveProperty("roles");
  expect(await platformSnapshot(runtime, "forged-owner-session")).toBeNull();
  expect(await changePlatform(runtime, owner.session.id, "flag.set", "local_registration", "true")).toBe("unchanged");
  const preEnrollment = await auth.api.signInEmail({ body: { email: alice.email, password: alice.password }, asResponse: true });
  const oldStaff = await active(sessionCookie(preEnrollment));

  const verifiedAlice = (await enroll(aliceCookie, alice.password)).verified;
  const aliceId = verifiedAlice.session.id;
  expect(await platformSnapshot(runtime, aliceId)).toHaveProperty("roles");
  await ddl.query("DELETE FROM public.auth_session WHERE id=$1", [oldStaff.session.id]);
  expect(await platformSnapshot(runtime, oldStaff.session.id)).toBeNull();
  expect(await changePlatform(runtime, aliceId, "flag.set", "unknown_flag", "true")).toBe("denied");
  expect(await changePlatform(runtime, aliceId, "flag.set", "local_registration", "false")).toBe("ok");
  expect(await changePlatform(runtime, aliceId, "flag.set", "local_registration", "false")).toBe("unchanged");
  expect((await post("sign-up/email", { ...alice, email: "blocked@example.com" })).status).toBe(403);
  expect(await changePlatform(runtime, aliceId, "flag.set", "local_registration", "true")).toBe("ok");

  const bobPassword = "a-different-local-password";
  const currentBobCookie = sessionCookie(await post("sign-in/email", { email: bob.email, password: bobPassword }));
  const currentBob = await active(currentBobCookie);
  const bobProfile = await session(currentBobCookie);
  if (!bobProfile) throw new Error("Expected a staff candidate profile.");
  expect(await platformSnapshot(runtime, currentBob.session.id)).toBeNull();
  expect(await changePlatform(runtime, aliceId, "role.grant", bobProfile.handle, "admin")).toBe("ok");
  expect(await platformSnapshot(runtime, currentBob.session.id)).toHaveProperty("roles");
  const { verified: verifiedBob, backupCode } = await enroll(currentBobCookie, bobPassword);
  const bobId = verifiedBob.session.id;
  expect(await platformSnapshot(runtime, bobId)).toHaveProperty("roles");
  expect(await changePlatform(runtime, bobId, "role.grant", ownerProfile.handle, "editor")).toBe("denied");
  expect(await changePlatform(runtime, bobId, "role.grant", bobProfile.handle, "owner")).toBe("denied");
  const memberCookie = sessionCookie(await post("sign-up/email", {
    email: "member@example.com", name: "Member", password: "member-local-fixture-password",
  }));
  const member = await session(memberCookie);
  if (!member) throw new Error("Expected a member profile.");
  expect(await changePlatform(runtime, bobId, "role.grant", member.handle, "editor")).toBe("ok");
  const memberId = (await active(memberCookie)).session.id;
  expect(await platformSnapshot(runtime, memberId)).toEqual({});
  expect(await changePlatform(runtime, bobId, "role.revoke", member.handle, "editor")).toBe("ok");
  expect(await platformSnapshot(runtime, memberId)).toBeNull();
  expect(await changePlatform(runtime, aliceId, "role.grant", bobProfile.handle, "editor")).toBe("ok");
  expect(await changePlatform(runtime, aliceId, "role.grant", bobProfile.handle, "moderator")).toBe("ok");
  expect(await changePlatform(runtime, aliceId, "role.revoke", bobProfile.handle, "admin")).toBe("ok");
  expect((await platformContext(runtime, bobId))?.staff_role).toBe("moderator");
  expect(await platformSnapshot(runtime, bobId)).toEqual({});
  expect(await changePlatform(runtime, bobId, "flag.set", "local_registration", "false")).toBe("denied");
  expect(await changePlatform(runtime, aliceId, "role.revoke", bobProfile.handle, "moderator")).toBe("ok");
  expect((await platformSnapshot(runtime, aliceId))?.audit?.[0]).toMatchObject({ action: "role.revoke", value: "moderator" });
  expect((await platformContext(runtime, bobId))?.staff_role).toBe("editor");
  expect(await platformSnapshot(runtime, bobId)).toEqual({});

  const challenge = await post("sign-in/email", { email: alice.email, password: alice.password });
  expect(await challenge.json()).toEqual({ ok: true, mfaRequired: true });
  const pendingCookie = challengeCookie(challenge);
  expect(await session(pendingCookie)).toBeNull();
  const completed = await post("two-factor/verify-totp", await totp(owner.user.id), pendingCookie);
  expect(completed.status).toBe(200);
  expect(await platformSnapshot(runtime, (await active(sessionCookie(completed))).session.id)).toHaveProperty("roles");

  const recover = await post("sign-in/email", { email: bob.email, password: bobPassword });
  expect(await recover.json()).toEqual({ ok: true, mfaRequired: true });
  const recovered = await post("two-factor/verify-backup-code", { code: backupCode }, challengeCookie(recover));
  expect(recovered.status).toBe(200);
  const backupCookie = sessionCookie(recovered);
  const backupId = (await active(backupCookie)).session.id;
  expect((await platformContext(runtime, backupId))?.mfa_method).toBe("backup");
  expect(await platformSnapshot(runtime, backupId)).toEqual({});
  expect(await changePlatform(runtime, backupId, "flag.set", "local_registration", "false")).toBe("denied");
  expect((await post("two-factor/disable", { password: bobPassword }, backupCookie)).status).toBe(200);
  expect(await platformSnapshot(runtime, bobId)).toEqual({});

  expect(await changePlatform(runtime, aliceId, "role.revoke", ownerProfile.handle, "owner")).toBe("last_owner");
  await ddl.query("UPDATE staff_mfa_proof SET verified_at = clock_timestamp() - interval '6 minutes' WHERE session_id = $1", [aliceId]);
  expect(await platformSnapshot(runtime, aliceId)).toHaveProperty("audit");
  expect(await changePlatform(runtime, aliceId, "role.grant", bobProfile.handle, "editor")).toBe("unchanged");
});

test("database guards concurrent owner removal, account cascades, and audit immutability", async () => {
  const users = await ddl.query<{ id: string; email: string }>("SELECT id, email FROM auth_user ORDER BY email");
  const second = users.rows.find((user) => user.email === bob.email);
  if (!second) throw Error("Expected the second fixture account.");
  await ddl.query("INSERT INTO role_assignment (user_id, role) VALUES ($1, 'owner')", [second.id]);
  const candidates = await ddl.query<{ user_id: string }>("SELECT user_id FROM role_assignment WHERE role = 'owner'");
  const outcomes = await Promise.allSettled(candidates.rows.map(({ user_id }) =>
    ddl.query("DELETE FROM role_assignment WHERE user_id = $1 AND role = 'owner'", [user_id]),
  ));
  expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
  expect(outcomes.find((outcome) => outcome.status === "rejected")).toMatchObject({ reason: { code: "23514" } });
  const owners = await ddl.query<{ user_id: string }>("SELECT user_id FROM role_assignment WHERE role = 'owner'");
  expect(owners.rowCount).toBe(1);
  await expect(ddl.query("DELETE FROM auth_user WHERE id = $1", [owners.rows[0].user_id]))
    .rejects.toMatchObject({ code: "23514" });
  await expect(runtime.query("DELETE FROM audit_event")).rejects.toMatchObject({ code: "42501" });
  await expect(ddl.query("UPDATE audit_event SET reason_code = 'local_operator'"))
    .rejects.toMatchObject({ code: "42501" });
  await expect(ddl.query("TRUNCATE audit_event")).rejects.toMatchObject({ code: "42501" });
  const { rows: [audit] } = await ddl.query("SELECT count(*)::int AS count FROM audit_event");
  expect(audit.count).toBe(10);
});

test("readiness fails closed without a working database and emits minimal responses", async () => {
  expect(await databaseReady(runtime)).toBe(true);
  const unavailable = new Pool();
  await unavailable.end();
  const down = healthResponse(await databaseReady(unavailable));
  expect(down.status).toBe(503);
  expect(await down.json()).toEqual({ status: "unavailable" });
  expect(await databaseReady(null)).toBe(false);
  expect(await healthResponse(true).json()).toEqual({ status: "ok" });
});

test("failed sign-ins are rate limited", async () => {
  let limited = false;
  for (let attempt = 0; attempt < 10; attempt++) {
    const response = await post("sign-in/email", { email: alice.email, password: "incorrect-password" });
    if (response.status === 429) {
      limited = true;
      expect(Boolean(response.headers.get("retry-after"))).toBe(true);
      break;
    }
    expect(response.status).toBe(401);
  }
  expect(limited).toBe(true);
}, 15_000);
