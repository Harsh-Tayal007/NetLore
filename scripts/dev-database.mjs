import { execFileSync } from "node:child_process";
import console from "node:console";
import { realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { isAbsolute, relative, sep } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { Pool } from "pg";
import { localSettings, readEnvironment } from "./local-dev-config.mjs";

const { prepareDatabase } = createRequire(import.meta.url)("./prepare-database.ts");
const [mode, started] = process.argv.slice(2);

async function backup(target) {
  const env = readEnvironment([".env.migrate.local"]);
  const root = env.NETLORE_BACKUP_DIR;
  const directory = root && isAbsolute(root) && await realpath(root).catch(() => null);
  if (!directory || !env.PGUSER) throw new Error("Set NETLORE_BACKUP_DIR and PGUSER for a fresh verified local backup.");
  const path = relative(await realpath("."), directory);
  if (!isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep)) {
    throw new Error("Use a private backup directory outside the repository.");
  }
  // Pin libpq to the same target. Never inherit a service or host override.
  const child = Object.fromEntries(Object.entries(env).filter(([key]) =>
    /^(PATH|SystemRoot|TEMP|TMP|APPDATA|USERPROFILE|HOME|NETLORE_PG_BIN|PGUSER|PGPASSWORD|PGPASSFILE)$/i.test(key)));
  try {
    execFileSync(process.execPath, ["scripts/database-backup.mjs", "create", directory], {
      env: { ...child, PGHOST: "127.0.0.1", PGPORT: target.port || "5432", PGDATABASE: target.pathname.slice(1) },
      stdio: "inherit", windowsHide: true,
    });
  } catch { throw new Error("Backup failed. Check the private directory, PostgreSQL tools and backup login."); }
}

let pool;
try {
  if (!["all", "services"].includes(mode) || !/^\d+$/.test(started)) throw new Error("Use the managed local startup command.");
  const { migrationUrl } = localSettings({ migrate: true, worker: mode === "all" });
  const target = new URL(migrationUrl);
  const inspect = mode === "services";
  pool = new Pool({ connectionString: migrationUrl, max: 1, connectionTimeoutMillis: 3000,
    options: inspect ? "-c default_transaction_read_only=on" : "-c lock_timeout=5000" });
  const { rows: [check] } = await pool.query(`SELECT current_user=session_user AND current_user='netlore_migrator'
    AND current_database()=$1 AND inet_server_addr()='127.0.0.1' AND inet_client_addr()='127.0.0.1'
    AND abs(extract(epoch FROM pg_postmaster_start_time())-$2::numeric)<5 AS local`,
  [target.pathname.slice(1), started]);
  if (!check.local) throw new Error("The connection does not match the managed local cluster.");
  const state = await prepareDatabase(pool, () => backup(target), inspect);
  console.log(`Schema: ${state.applied}/${state.expected} checksums verified, ${state.pending} pending. Worker grants: ${state.grants === null
    ? "check after upgrade" : state.grants ? state.refreshed ? "refreshed" : "current" : "missing"}.`);
} catch (error) {
  console.error(error.constructor === Error && /^(Set NETLORE_|Use a private|Backup failed|Applied migration|Migration |Provision |Stop the app|The connection|Worker grant)/.test(error.message)
    ? error.message : "Local schema check failed. Check development settings, migration access and worker grants.");
  process.exitCode = 1;
} finally { await pool?.end(); }
