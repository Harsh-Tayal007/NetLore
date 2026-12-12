import { open } from "node:fs/promises";
import { Pool } from "pg";
import { publishDirectorySeed } from "../src/modules/directory/seed";
import { MAX_SEED_BYTES, parseDirectorySeed, SeedError } from "../src/modules/directory/seed-input";
import { databaseUrl, migrationRole } from "../src/modules/platform/auth/config";

async function main() {
  const [, , owner, path, mode, ...extra] = process.argv;
  if (!owner || !/^[A-Za-z0-9_]{3,30}$/.test(owner) || !path || extra.length || (mode && mode !== "--publish")) {
    throw new SeedError("Usage: node --env-file=.env.migrate.local --import tsx scripts/seed-directory.ts <owner-handle> <seed.json> [--publish]");
  }
  let source: string;
  const file = await open(path, "r").catch(() => { throw new SeedError("Could not open the seed file."); });
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_SEED_BYTES) throw new SeedError("Choose a regular seed file up to 512 KiB.");
    const buffer = Buffer.alloc(MAX_SEED_BYTES + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_SEED_BYTES) throw new SeedError("The seed file exceeds 512 KiB.");
    try { source = new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytesRead)); }
    catch { throw new SeedError("The seed file must be UTF-8."); }
  } finally { await file.close(); }
  const seed = parseDirectorySeed(source, new Date().toISOString().slice(0, 10));
  if (mode !== "--publish") {
    console.log(`Valid seed with ${seed.resources.length} resources and ${seed.categories.length} categories. Review each source before publishing.`);
    return;
  }
  const connectionString = databaseUrl(process.env.MIGRATION_DATABASE_URL, migrationRole);
  const url = new URL(connectionString);
  if (url.hostname !== "127.0.0.1" || url.search) throw new SeedError("Use a loopback migration URL without query parameters.");
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  try {
    const result = await publishDirectorySeed(pool, owner, seed);
    console.log(`Published ${result.published} resources. ${result.existing} identical entries already existed.`);
  } finally { await pool.end(); }
}

main().catch((error: unknown) => {
  console.error(error instanceof SeedError ? error.message : "Directory seed failed. Check the migration connection and existing canonical URLs. No seed changes were committed.");
  process.exitCode = 1;
});
