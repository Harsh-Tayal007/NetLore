import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { databaseUrl, migrationRole } from "../src/modules/platform/auth/config";

async function main() {
  const sql = await readFile(new URL(process.env.NETLORE_WORKER_MODE === "scheduled"
    ? "../worker/grant-scheduled.sql" : "../worker/grant.sql", import.meta.url), "utf8");
  const pool = new Pool({ connectionString: databaseUrl(process.env.MIGRATION_DATABASE_URL, migrationRole), max: 1 });
  try {
    const { rows: [identity] } = await pool.query<{ role: string }>("SELECT current_user AS role");
    if (identity.role !== migrationRole) throw new Error("Wrong migration role.");
    await pool.query(sql);
    console.log("Worker queue grants applied.");
  } finally {
    await pool.end();
  }
}

void main().catch(() => {
  console.error("Worker grants failed. Check the latest migrations, the migration credentials, and the dedicated worker login.");
  process.exitCode = 1;
});
