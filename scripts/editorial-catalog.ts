import { open, writeFile } from "node:fs/promises";
import { Pool } from "pg";
import { exportEditorialCatalog } from "../src/modules/editorial/catalog-export";
import { catalogDigest, maxCatalogBytes, parseEditorialCatalog } from "../src/modules/editorial/catalog-format";
import { transferEditorialCatalog } from "../src/modules/editorial/catalog-import";
import { createAuth } from "../src/modules/platform/auth/auth";
import { databaseUrl, loadRuntimeConfig, runtimeRole } from "../src/modules/platform/auth/config";

async function main() {
  const [mode, path, digest, count = "25", ...rest] = process.argv.slice(2);
  if (!path || rest.length || !["export", "validate", "plan", "apply"].includes(mode)
    || (mode === "apply" ? !/^[a-f0-9]{64}$/.test(digest ?? "") || !/^(?:[1-9]|[1-4][0-9]|50)$/.test(count) : digest !== undefined)) {
    throw new Error("Usage: catalog:transfer -- export|validate|plan <catalog.json> | apply <catalog.json> <confirmed-digest> [1–50]");
  }
  const load = async () => {
    const file = await open(path, "r");
    try {
      const data = Buffer.alloc(maxCatalogBytes + 1);
      const { bytesRead } = await file.read({ buffer: data, length: data.length });
      if (bytesRead > maxCatalogBytes || (await file.stat()).size > maxCatalogBytes) throw new Error("Catalog exceeds 8 MiB.");
      return parseEditorialCatalog(JSON.parse(data.toString("utf8", 0, bytesRead)));
    } finally { await file.close(); }
  };
  if (mode === "validate") {
    const catalog = await load();
    console.log(JSON.stringify({ mode, digest: catalogDigest(catalog), counts:
      Object.fromEntries(Object.entries(catalog).flatMap(([kind, rows]) => Array.isArray(rows) ? [[kind, rows.length]] : [])) }));
    return;
  }
  const pool = new Pool({ connectionString: databaseUrl(process.env.DATABASE_URL, runtimeRole),
    max: 2, connectionTimeoutMillis: 5_000, statement_timeout: 15_000, application_name: "netlore-catalog-transfer" });
  try {
    if (mode === "export") {
      const catalog = await exportEditorialCatalog(pool);
      const output = JSON.stringify(catalog, null, 2) + "\n";
      if (Buffer.byteLength(output) > maxCatalogBytes) throw new Error("Catalog exceeds 8 MiB.");
      await writeFile(path, output, { flag: "wx", mode: 0o600 });
      console.log(JSON.stringify({ mode, digest: catalogDigest(catalog) }));
      return;
    }
    const config = loadRuntimeConfig({ ...process.env, NODE_ENV: process.env.NODE_ENV ?? "development" });
    const cookie = process.env.NETLORE_IMPORT_COOKIE;
    if (!config || !cookie || !/^(?:__Secure-)?netlore\.session_token=[^;\s]+$/.test(cookie)) {
      throw new Error("Use the target environment and a current Owner or Admin session in NETLORE_IMPORT_COOKIE.");
    }
    const auth = createAuth(pool, { ...config, registrationOpen: false });
    const active = await auth.api.getSession({ headers: new Headers({ cookie, origin: config.origin }),
      query: { disableRefresh: true, disableCookieCache: true } });
    if (!active) throw new Error("The target session is unavailable. Sign in again as an Owner or Admin.");
    const result = await transferEditorialCatalog(pool, active.session.id, await load(), { confirm: digest, limit: Number(count) });
    console.log(JSON.stringify(result, null, 2));
  } finally { await pool.end(); }
}

void main().catch((error: unknown) => {
  // PostgreSQL errors and JSON parser detail can contain data. Print only controlled workflow errors.
  const prefix = /^(Usage:|Invalid [a-z]|Duplicate |Unexpected ratio|Catalog exceeds|Use the target|The target session|A current Owner|Fandom taxonomy|Confirmation does|Use a batch|Staff import limit)/;
  console.error(error instanceof Error && error.constructor === Error && prefix.test(error.message)
    ? error.message : "Catalog operation failed. Check the manifest, target database, permissions and output path. A failed batch writes no drafts.");
  process.exitCode = 1;
});
