import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { migrationRole } from "../modules/platform/auth/config";

const migrationsDirectory = new URL("../../migrations/", import.meta.url);

export async function readMigrations() {
  const files = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql")).sort();
  if (!files.length || files.some((name, index) => !name.startsWith(`${String(index + 1).padStart(3, "0")}_`))) {
    throw new Error("Expected contiguous numbered SQL migrations.");
  }
  return Promise.all(files.map(async (version) => {
    const sql = (await readFile(new URL(version, migrationsDirectory), "utf8")).replace(/\r\n/g, "\n");
    return { version, sql, checksum: createHash("sha256").update(sql).digest("hex") };
  }));
}

export async function migrationStatus(pool: Pool) {
  const migrations = await readMigrations();
  const { rows } = await pool.query<{ version: string; checksum: string }>(
    "SELECT version, checksum FROM public.netlore_migration ORDER BY version",
  );
  return {
    current: rows.length === migrations.length && rows.every((row, index) =>
      row.version === migrations[index]?.version && row.checksum === migrations[index]?.checksum),
    applied: rows.length,
    expected: migrations.length,
  };
}

export async function migrate(pool: Pool) {
  const migrations = await readMigrations();
  const client = await pool.connect();
  let broken = false;
  try {
    const { rows: [identity] } = await client.query<{ role: string }>("SELECT current_user AS role");
    if (identity.role !== migrationRole) throw new Error("Migrations require the standalone migration role.");

    await client.query("BEGIN");
    await client.query("SET LOCAL search_path TO public, pg_catalog");
    await client.query("SELECT pg_advisory_xact_lock(1432678297, 243907)");
    await client.query(`CREATE TABLE IF NOT EXISTS public.netlore_migration (
      version text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const { rows } = await client.query<{ version: string; checksum: string }>(
      "SELECT version, checksum FROM public.netlore_migration ORDER BY version",
    );
    if (rows.some((row, index) => row.version !== migrations[index]?.version || row.checksum !== migrations[index].checksum)) {
      throw new Error("Applied migration history differs from the checked-in SQL.");
    }

    const applied: string[] = [];
    for (const { version, sql, checksum } of migrations.slice(rows.length)) {
      try {
        await client.query(sql);
        await client.query("INSERT INTO public.netlore_migration(version, checksum) VALUES ($1, $2)", [version, checksum]);
      } catch (error) {
        throw new Error(`Migration ${version} failed.`, { cause: error });
      }
      applied.push(version);
    }
    await client.query("COMMIT");
    return applied;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => { broken = true; });
    throw error;
  } finally {
    client.release(broken);
  }
}
