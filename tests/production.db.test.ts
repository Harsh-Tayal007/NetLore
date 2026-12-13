import { afterAll, beforeAll, expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import { Pool as PgPool } from "pg";
import { createAppDb } from "../src/db/database";
import { migrate, migrationStatus, readMigrations } from "../src/db/migrations";
import { countBookmarks, saveBookmark } from "../src/modules/library/repository";
import { createAuth } from "../src/modules/platform/auth/auth";
import { databaseReady } from "../src/modules/platform/health";
import { normalizePrivateUrl } from "../src/shared/private-url";
import { emptyTestDatabase } from "./support/postgres";

let ddl: Pool;
let runtime: Pool;

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
});
afterAll(async () => { await Promise.all([ddl?.end(), runtime?.end()]); });

test("a previous schema upgrades once under concurrent migrators and readiness honors live worker leases", async () => {
  const past = (await readMigrations()).slice(0, 40);
  expect(past.at(-1)?.version).toBe("040_collection_shares.sql");
  const client = await ddl.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL search_path TO public, pg_catalog");
    await client.query(`CREATE TABLE public.netlore_migration (version text PRIMARY KEY,
      checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    for (const { version, sql, checksum } of past) {
      await client.query(sql);
      await client.query("INSERT INTO public.netlore_migration(version,checksum) VALUES($1,$2)", [version, checksum]);
    }
    await client.query("UPDATE public.feature_flag SET enabled = true WHERE key = 'local_registration'");
    await client.query("COMMIT");
  } finally {
    client.release(true);
  }
  expect(await databaseReady(runtime)).toBe(false);
  expect(await migrationStatus(ddl)).toMatchObject({ current: false, applied: 40 });
  const applied = await Promise.all([migrate(ddl), migrate(ddl)]);
  expect(applied.flat()).toEqual(["041_production_readiness.sql", "042_staff_editorial_import.sql", "043_trusted_editorial_studio.sql",
    "044_editorial_publication_eligibility.sql", "045_publication_confirmation.sql", "046_bookmark_share_snapshots.sql",
    "047_worker_lifecycle.sql", "048_catalog_category_transfer.sql", "049_reject_unchanged_resource_edits.sql", "050_scheduled_worker.sql"]);
  expect(await migrationStatus(ddl)).toEqual({ current: true, applied: 50, expected: 50 });
  expect((await runtime.query("SELECT enabled FROM public.feature_flag WHERE key = 'local_registration'")).rows[0])
    .toEqual({ enabled: true });
  expect(await databaseReady(runtime)).toBe(true);
  expect(await databaseReady(runtime, true)).toBe(false);
  await ddl.query(`INSERT INTO netlore_jobs.worker_heartbeat(worker_id, started_at, last_seen_at, version)
    VALUES (gen_random_uuid(), now(), now(), '0.0.0-test')`);
  expect(await databaseReady(runtime, true)).toBe(true);
  await ddl.query("UPDATE netlore_jobs.worker_heartbeat SET terminal_state='stopped'");
  expect(await databaseReady(runtime, true)).toBe(false);
  await ddl.query("UPDATE netlore_jobs.worker_heartbeat SET terminal_state=NULL");
  await ddl.query(`UPDATE netlore_jobs.worker_heartbeat SET started_at = now() - interval '10 minutes',
    last_seen_at = now() - interval '5 minutes'`);
  expect(await databaseReady(runtime, true)).toBe(false);
  await expect(runtime.query("SELECT * FROM netlore_jobs.worker_heartbeat")).rejects.toMatchObject({ code: "42501" });
}, 20_000);

test.skipIf(!process.env.NETLORE_TEST_RESTORE_DIR)("native backup and isolated restore preserve confinement and replay later erasure", async () => {
  const dir = process.env.NETLORE_TEST_RESTORE_DIR!;
  const adminUrl = new URL(process.env.NETLORE_TEST_ADMIN_URL!);
  const source = new URL(process.env.TEST_DATABASE_URL!);
  const runtimeUrl = new URL(process.env.TEST_RUNTIME_DATABASE_URL!);
  if (adminUrl.host !== source.host || source.pathname !== "/netlore_test_production" || adminUrl.pathname !== "/netlore_test_control") {
    throw new Error("The restore drill requires the isolated production test database.");
  }
  const auth = createAuth(runtime, { origin: "http://127.0.0.1:3000", secret: "isolated-restore-fixture-secret-only", registrationOpen: true });
  const fixture = async (name: string) => (await auth.api.signUpEmail({
    body: { email: name.toLowerCase().replaceAll(" ", "-") + "@example.test", name, password: "disposable-recovery-test-password" },
  })).user.id;
  const owner = await fixture("Restore fixture");
  const neighbor = await fixture("Other fixture");
  const bookmark = normalizePrivateUrl("https://example.org/private-recovery-fixture")!;
  expect((await saveBookmark(createAppDb(runtime), owner, { ...bookmark, title: "Private restore fixture", note: null })).outcome).toBe("saved");
  await mkdir(dir, { recursive: true });

  const nativeEnv = {
    ...process.env, PGHOST: source.hostname, PGPORT: source.port, PGDATABASE: source.pathname.slice(1),
    PGUSER: adminUrl.username, PGPASSWORD: decodeURIComponent(adminUrl.password),
  };
  const restored = "netlore_restore_production";
  const admin = new PgPool({ connectionString: adminUrl.href });
  try {
    await admin.query("CREATE DATABASE netlore_restore_production OWNER netlore_migrator");
    await admin.query("REVOKE CONNECT ON DATABASE netlore_restore_production FROM PUBLIC");
    await admin.query("GRANT CONNECT ON DATABASE netlore_restore_production TO netlore_runtime");
  } finally {
    await admin.end();
  }
  const node = (args: string[], env: NodeJS.ProcessEnv) => {
    const run = spawnSync(process.execPath, args, { env, encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
  };
  node(["scripts/database-backup.mjs", "create", dir], nativeEnv);
  const backup = join(dir, (await readdir(dir)).find((name) => name.startsWith("netlore-") && !name.endsWith(".incomplete"))!);
  node(["scripts/database-backup.mjs", "verify", backup], nativeEnv);
  const ledger = join(dir, "deletions.json");
  expect((await ddl.query("SELECT public.purge_account_for_release($1) AS state", [owner])).rows[0].state).toBe("ok");
  await ddl.query("INSERT INTO public.account_deletion(user_id,deleted_at) VALUES($1,now())", [owner]);
  node(["--import", "tsx", "scripts/account-deletions.ts", "export", ledger], { ...process.env, MIGRATION_DATABASE_URL: source.href });
  const command = process.platform === "win32" ? "pg_restore.exe" : "pg_restore";
  const executable = process.env.NETLORE_PG_BIN ? join(process.env.NETLORE_PG_BIN, command) : command;
  const restore = spawnSync(executable, ["--no-password", "--exit-on-error", "--single-transaction", "--dbname", restored, join(backup, "database.dump")],
    { env: nativeEnv, encoding: "utf8" });
  expect(restore.status, restore.stderr).toBe(0);
  source.pathname = runtimeUrl.pathname = restored;
  const restoredDdl = new PgPool({ connectionString: source.href });
  const restoredRuntime = new PgPool({ connectionString: runtimeUrl.href });
  try {
    const db = createAppDb(restoredRuntime);
    expect((await migrationStatus(restoredDdl)).current).toBe(true);
    expect(await countBookmarks(db, owner)).toBe(1);
    expect(await countBookmarks(db, neighbor)).toBe(0);
    node(["--import", "tsx", "scripts/account-deletions.ts", "replay", ledger], { ...process.env, MIGRATION_DATABASE_URL: source.href });
    expect((await restoredDdl.query("SELECT id FROM public.auth_user WHERE id = ANY($1)", [[owner, neighbor]])).rows)
      .toEqual([{ id: neighbor }]);
    expect(await countBookmarks(db, owner)).toBe(0);
  } finally {
    await Promise.all([restoredDdl.end(), restoredRuntime.end()]);
  }
}, 30_000);
