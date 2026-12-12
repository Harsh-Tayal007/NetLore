import { readFile, stat } from "node:fs/promises";
import { Pool } from "pg";
import { ContentImportError, importFandomContent, parseContentManifest } from "../src/modules/fandoms/content-import";
import { createAuth } from "../src/modules/platform/auth/auth";
import { databaseUrl, loadRuntimeConfig, migrationRole } from "../src/modules/platform/auth/config";

async function main() {
  const [mode, path, ...extra] = process.argv.slice(2);
  if (!path || extra.length || !["validate", "plan", "apply"].includes(mode)) {
    throw new ContentImportError("Usage: npm run fandom:import -- validate|plan|apply <manifest.json>");
  }
  if ((await stat(path)).size > 256 * 1024) throw new ContentImportError("The manifest exceeds 256 KiB.");
  const manifest = parseContentManifest(await readFile(path, "utf8"));
  if (mode === "validate") {
    console.log("Valid manifest for " + manifest.fandom.slug + ".");
    return;
  }
  const config = loadRuntimeConfig({ ...process.env, NODE_ENV: "development" });
  const migration = databaseUrl(process.env.MIGRATION_DATABASE_URL, migrationRole);
  if (!config) throw new ContentImportError("Configure the local runtime and migration database connections.");
  const loopback = (host: string) => ["localhost", "127.0.0.1"].includes(host);
  const writer = new URL(config.database);
  const schema = new URL(migration);
  if (!loopback(writer.hostname) || !loopback(schema.hostname) || !loopback(new URL(config.origin).hostname)
      || writer.pathname !== schema.pathname || (writer.port || "5432") !== (schema.port || "5432")
      || writer.search || schema.search) throw new ContentImportError("Runtime and migration roles must use the same local loopback database.");
  const cookie = process.env.NETLORE_IMPORT_COOKIE;
  if (!cookie || !/^netlore\.session_token=[^;\s]+$/.test(cookie)) throw new ContentImportError("Provide a local signed-in session cookie as NETLORE_IMPORT_COOKIE.");
  const ddl = new Pool({ connectionString: migration, connectionTimeoutMillis: 3000, options: "-c default_transaction_read_only=on" });
  const pool = new Pool({ connectionString: config.database, connectionTimeoutMillis: 3000 });
  try {
    const { rowCount } = await ddl.query("SELECT 1 FROM public.netlore_migration WHERE version=$1", ["031_staff_session_rbac.sql"]);
    if (!rowCount) throw new ContentImportError("Migration 031 is pending. Review and run npm run db:migrate, then plan the import again.");
    const auth = createAuth(pool, { ...config, registrationOpen: false });
    const active = await auth.api.getSession({ headers: new Headers({ cookie, origin: config.origin }), query: { disableRefresh: true } });
    if (!active) throw new ContentImportError("The signed-in session expired. Sign in and verify your authenticator again.");
    const plan = await importFandomContent(pool, active.session.id, manifest);
    console.log(JSON.stringify({ mode: "plan", database: decodeURIComponent(writer.pathname.slice(1)), receipt: plan }, null, 2));
    if (plan.some((row) => row.status === "conflict")) throw new ContentImportError("Resolve import conflicts before applying.");
    if (mode === "apply") {
      const receipt = await importFandomContent(pool, active.session.id, manifest, true);
      console.log(JSON.stringify({ mode: "apply", receipt }, null, 2));
    }
  } finally {
    await Promise.all([ddl.end(), pool.end()]);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof ContentImportError ? error.message : "The import failed. Check the manifest path, local configuration, connection and session.");
  if (error instanceof ContentImportError && error.receipt.length) {
    console.error(JSON.stringify({ mode: "rolled_back", receipt: error.receipt.map((row) => ({
      ...row, status: row.status === "created" ? "would_create" : row.status,
    })) }, null, 2));
  }
  process.exitCode = 1;
});

