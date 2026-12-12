import { Pool } from "pg";
import { migrationStatus } from "../src/db/migrations";
import { bulkSelections, runBulkContent, type BulkSelection } from "../src/modules/fandoms/bulk-content";
import { verifyImportBackup } from "../src/modules/fandoms/verify-import-backup";
import { readInitialContent } from "../src/modules/fandoms/initial-content";
import { createAuth } from "../src/modules/platform/auth/auth";
import { databaseUrl, loadRuntimeConfig, migrationRole } from "../src/modules/platform/auth/config";

class ImportError extends Error {}

async function main() {
  const [mode, scope = "all", backup, size = "25", confirmedBatch, ...extra] = process.argv.slice(2);
  const selection = bulkSelections.find((value): value is BulkSelection => scope === value);
  const limit = Number(size);
  const apply = mode === "apply" || mode === "apply-staff";
  const staffBatch = mode === "apply-staff" ? confirmedBatch : undefined;
  if (!selection || extra.length || !(mode === "plan" && !backup ||
    apply && backup && Number.isInteger(limit) && limit >= 1 && limit <= 50
    && (mode === "apply-staff" ? /^initial-[a-f0-9]{12}$/.test(staffBatch ?? "") : !confirmedBatch))) {
    throw new ImportError("Usage: content:import -- plan [selection] | apply <selection> <backup-folder> [1–50] | apply-staff <selection> <backup-folder> <1–50> <batch-id>");
  }
  if (process.env.NODE_ENV === "production") throw new ImportError("Bulk onboarding requires a local development environment.");
  const batch = readInitialContent();
  const config = loadRuntimeConfig({ ...process.env, NODE_ENV: "development" });
  if (!config) throw new ImportError("Configure the local NetLore runtime.");
  const migration = databaseUrl(process.env.MIGRATION_DATABASE_URL, migrationRole);
  const writer = new URL(config.database);
  const schema = new URL(migration);
  const loopback = (value: string) => ["127.0.0.1", "localhost"].includes(value);
  const database = decodeURIComponent(writer.pathname.slice(1));
  if (![writer.hostname, schema.hostname, new URL(config.origin).hostname].every(loopback)
    || writer.hostname !== schema.hostname || writer.pathname !== schema.pathname
    || (writer.port || "5432") !== (schema.port || "5432")
    || writer.search || schema.search || writer.hash || schema.hash) {
    throw new ImportError("Use matching, explicit loopback database connections for the runtime and migration roles.");
  }
  const cookie = process.env.NETLORE_IMPORT_COOKIE;
  if (!cookie || !/^netlore\.session_token=[^;\s]+$/.test(cookie)) {
    throw new ImportError("Provide a signed-in owner or admin session in NETLORE_IMPORT_COOKIE.");
  }
  const pool = new Pool({ connectionString: config.database, max: 2, connectionTimeoutMillis: 3000, statement_timeout: 8000 });
  const ddl = new Pool({ connectionString: migration, max: 1, connectionTimeoutMillis: 3000, options: "-c default_transaction_read_only=on" });
  try {
    const migrations = await migrationStatus(ddl);
    if (!migrations.current) throw new ImportError("Local migration checksums or versions differ from the repository.");
    const auth = createAuth(pool, { ...config, registrationOpen: false });
    const active = await auth.api.getSession({ headers: new Headers({ cookie, origin: config.origin }),
      query: { disableRefresh: true, disableCookieCache: true } });
    if (!active) throw new ImportError("The session expired. Sign in again as a local owner or admin.");
    if (apply) await verifyImportBackup(backup!, database).catch((error: Error) => { throw new ImportError(error.message); });
    const plan = await runBulkContent(pool, active.session.id, batch, { selection: apply ? "all" : selection });
    console.log(JSON.stringify({ mode: "plan", database, migrations: migrations.applied, at: new Date().toISOString(), ...plan }, null, 2));
    if (apply) {
      if (plan.rows.some((row) => row.state === "conflict")) {
        console.error("Existing conflicts will be skipped. The receipt lists affected records.");
      }
      const receipt = await runBulkContent(pool, active.session.id, batch, { selection, apply: true, limit, staffBatch });
      console.log(JSON.stringify({ mode, selection, at: new Date().toISOString(), ...receipt }, null, 2));
    }
  } finally {
    await Promise.all([ddl.end(), pool.end()]);
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof ImportError || error instanceof Error && error.message === "A current owner or administrator session is required."
    ? error.message : "Bulk onboarding failed. Check local configuration and migration history. A failed batch writes no drafts.");
  process.exitCode = 1;
});
