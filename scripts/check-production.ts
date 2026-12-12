import { access, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { Pool } from "pg";
import { migrationStatus } from "../src/db/migrations";
import { extensionOrigin } from "../src/modules/extension/access";
import { databaseUrl, loadRuntimeConfig, migrationRole } from "../src/modules/platform/auth/config";
import { databaseReady } from "../src/modules/platform/health";
import { productionContact } from "../src/modules/platform/release/contact";
import { workerRole } from "../worker/queue";

let blockers = 0;
function result(level: "PASS" | "FAIL" | "PENDING" | "DEFERRED", item: string) {
  if (level === "FAIL") blockers += 1;
  console.log(`${level} ${item}`);
}

function flag(name: "NETLORE_REQUIRE_WORKER" | "NETLORE_NETWORK_TOOLS_ENABLED") {
  const value = process.env[name];
  if (value !== undefined && value !== "0" && value !== "1") result("FAIL", `${name} must be 0 or 1`);
  return value === "1";
}

async function check() {
  const env = { ...process.env, NODE_ENV: "production" };
  const [major, minor] = process.versions.node.split(".").map(Number);
  result(major === 22 && minor >= 24 ? "PASS" : "FAIL", "Node.js production security baseline (Node 22.24.0+ on 22.x)");
  let runtime: NonNullable<ReturnType<typeof loadRuntimeConfig>> | undefined;
  try {
    runtime = loadRuntimeConfig(env) ?? undefined;
    const host = new URL(runtime!.origin).hostname;
    if (!host.includes(".") || host.endsWith(".") || /\.(?:example|invalid|test|localhost)$/.test(host) ||
        /(?:^|\.)example\.(?:com|org|net)$/.test(host) || /^\d+(?:\.\d+){3}$/.test(host)) throw new Error();
    result("PASS", "HTTPS origin and authentication settings");
  } catch {
    runtime = undefined;
    result("FAIL", "Set a real HTTPS APP_ORIGIN and matching BETTER_AUTH_URL, runtime database URL, and generated auth secret");
  }
  result(productionContact(process.env.NETLORE_CONTACT_EMAIL) ? "PASS" : "FAIL", "Public operator contact");
  const workerEnabled = flag("NETLORE_REQUIRE_WORKER");
  if (workerEnabled || process.env.WORKER_DATABASE_URL) {
    try {
      databaseUrl(process.env.WORKER_DATABASE_URL, workerRole);
      result("PASS", "Dedicated worker database URL syntax");
      if (!workerEnabled) result("PENDING", "Verify worker grants and a live heartbeat in staging");
    } catch {
      result("FAIL", "Dedicated worker database URL syntax");
    }
  } else result("PENDING", "Worker configuration for reminders and background tasks");
  if (process.env.NETLORE_EXTENSION_ORIGIN) {
    result(extensionOrigin.safeParse(process.env.NETLORE_EXTENSION_ORIGIN).success ? "PASS" : "FAIL", "Chromium extension origin syntax");
  } else result("PENDING", "Chromium extension installation and origin if included in release");
  if (flag("NETLORE_NETWORK_TOOLS_ENABLED") || process.env.NETLORE_FETCH_EGRESS_VERIFIED === "1") {
    result("FAIL", "Reference deployment excludes outbound fetch. Use the separately attested Linux topology");
  } else result("DEFERRED", "Optional outbound fetch pending the Linux isolation gate");
  try {
    const directory = process.env.NETLORE_BACKUP_DIR;
    if (!directory || !(await stat(directory)).isDirectory()) throw new Error();
    await access(directory, constants.R_OK | constants.W_OK);
    result("PASS", "Backup directory access");
  } catch {
    result("FAIL", "Configure an accessible, restricted backup directory");
  }

  const database = runtime?.database;
  await Promise.all([
    checkDatabase("Migration database connection or history", () => databaseUrl(process.env.MIGRATION_DATABASE_URL, migrationRole),
      async (pool) => {
        const state = await migrationStatus(pool);
        result(state.current ? "PASS" : "FAIL", `Migration history (${state.applied}/${state.expected})`);
      }),
    database && checkDatabase("Runtime database and required worker readiness", () => database, async (pool) => {
      result(await databaseReady(pool, workerEnabled) ? "PASS" : "FAIL", "Runtime database and required worker readiness");
    }),
  ]);
}

async function checkDatabase(label: string, url: () => string, verify: (pool: Pool) => Promise<void>) {
  let pool: Pool | undefined;
  try {
    pool = new Pool({ connectionString: url(), connectionTimeoutMillis: 3000, statement_timeout: 5000 });
    await verify(pool);
  } catch {
    result("FAIL", label);
  } finally {
    await pool?.end();
  }
}

void check().catch(() => {
  result("FAIL", "Production preflight could not finish");
}).finally(() => {
  result("PENDING", "Owner QA, legal approval, staged recovery and alerts, approved host and TLS, editorial policy rehearsal, and verified email before opening registration");
  process.exitCode = blockers ? 1 : 0;
});
