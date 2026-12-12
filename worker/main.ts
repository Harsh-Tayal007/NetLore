import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { version } from "../package.json";
import { databaseUrl } from "../src/modules/platform/auth/config";
import { connectQueue, workerRole } from "./queue";
import { runWorker, workerConcurrency } from "./run";
import { connectMonitor } from "./monitor";

function report(level: "info" | "error", event: string) {
  const message = JSON.stringify({ time: new Date().toISOString(), level, event, version });
  if (level === "error") console.error(message);
  else console.log(message);
}

function databaseFailure(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  switch (code) {
    case "28P01": case "28000": return "database_authentication_failed";
    case "42501": return "queue_permissions_missing";
    case "3F000": case "42P01": case "42883": return "queue_schema_missing";
    case "ECONNREFUSED": case "ETIMEDOUT": case "ENOTFOUND": return "database_unreachable";
    default: return "database_check_failed";
  }
}

async function main() {
  let connectionString;
  try { connectionString = databaseUrl(process.env.WORKER_DATABASE_URL, workerRole); }
  catch {
    report("error", "worker.invalid_database_configuration");
    process.exitCode = 1;
    return;
  }
  const pool = new Pool({
    connectionString,
    application_name: "netlore-worker",
    max: workerConcurrency + 1,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
  });
  pool.on("error", () => report("error", "worker.connection_failed"));
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  if (process.connected) process.once("disconnect", shutdown);
  try {
    const { rows: [identity] } = await pool.query<{ allowed: boolean }>(`
      SELECT current_user = $1 AND session_user = $1 AND NOT r.rolsuper AND NOT r.rolcreaterole
        AND NOT r.rolcreatedb AND NOT r.rolreplication AND NOT r.rolbypassrls
        AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid) AS allowed
      FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
    `, [workerRole]);
    if (!identity?.allowed) {
      report("error", "worker.disallowed_database_role");
      process.exitCode = 1;
      return;
    }
    const worker = randomUUID();
    const queue = connectQueue(pool, worker, version);
    const token = process.env.NETLORE_FETCH_TOKEN ?? "";
    const monitor = process.platform === "linux" && process.env.NETLORE_FETCH_EGRESS_VERIFIED === "1" && /^[a-f0-9]{64}$/.test(token)
      ? connectMonitor(pool, worker, token, process.env.NETLORE_NETWORK_TOOLS_ENABLED === "1") : undefined;
    if (stop.signal.aborted) return;
    await queue.heartbeat();
    report("info", "worker.started");
    await runWorker(queue, stop.signal, (event) => report("error", event), monitor);
    report("info", "worker.stopped");
  } catch (error) {
    report("error", `worker.${databaseFailure(error)}`);
    process.exitCode = 1;
  } finally {
    process.off("SIGINT", shutdown);
    process.off("SIGTERM", shutdown);
    process.off("disconnect", shutdown);
    if (process.connected) process.disconnect?.();
    await pool.end();
  }
}

void main().catch(() => {
  report("error", "worker.startup_or_shutdown_failed");
  process.exitCode = 1;
});
