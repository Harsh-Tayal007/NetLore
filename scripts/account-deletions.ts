import { readFile, stat, writeFile } from "node:fs/promises";
import { Pool } from "pg";
import { z } from "zod";
import { databaseUrl, migrationRole } from "../src/modules/platform/auth/config";

const ledger = z.strictObject({ schemaVersion: z.literal(1), deletions: z.array(z.strictObject({
  userId: z.string().min(1).max(255), deletedAt: z.iso.datetime(),
})).max(50_000) });
class DrillError extends Error {}

async function main() {
  const [, , mode,path,...extra] = process.argv;
  if ((mode !== "export" && mode !== "replay") || !path || extra.length) throw new DrillError("Usage: npm run db:deletions -- export|replay <ledger.json>");
  const connectionString = databaseUrl(process.env.MIGRATION_DATABASE_URL,migrationRole);
  const url = new URL(connectionString);
  const expected = url.pathname.slice(1);
  if (mode === "replay" && (url.hostname !== "127.0.0.1" || url.search || !/^netlore_restore_[a-z0-9_]+$/.test(expected))) {
    throw new DrillError("Replay requires a separate loopback netlore_restore_<suffix> database.");
  }
  const pool = new Pool({ connectionString,max: 1,connectionTimeoutMillis: 3000,statement_timeout: 5000 });
  try {
    const { rows: [identity] } = await pool.query<{ role: string; address: string; database: string }>(
      "SELECT current_user AS role, host(inet_server_addr()) AS address, current_database() AS database");
    if (identity.role !== migrationRole || identity.database !== expected ||
        (mode === "replay" && identity.address !== "127.0.0.1")) {
      throw new DrillError("The connection did not reach the expected database and migration role.");
    }
    if (mode === "export") {
      const result = await pool.query<{ userId: string; deletedAt: Date }>(
        'SELECT user_id AS "userId", deleted_at AS "deletedAt" FROM public.account_deletion ORDER BY deleted_at,user_id LIMIT 50001');
      if (result.rows.length > 50_000) throw new DrillError("The ledger exceeds this tool’s 50,000-record limit.");
      await writeFile(path,JSON.stringify({ schemaVersion: 1,deletions: result.rows }),{ flag: "wx",mode: 0o600 });
      console.log(`Exported ${result.rows.length} deletion records.`);
      return;
    }
    const info = await stat(path);
    if (!info.isFile() || info.size > 32 * 1024 * 1024) throw new DrillError("Use a regular ledger file no larger than 32 MiB.");
    const parsed = ledger.safeParse(JSON.parse(await readFile(path,"utf8")));
    if (!parsed.success) throw new DrillError("The deletion ledger format is invalid.");
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query("BEGIN");
      let purged = 0;
      for (const { userId,deletedAt } of parsed.data.deletions) {
        const { rows: [outcome] } = await client.query<{ result: string }>("SELECT public.purge_account_for_release($1) AS result",[userId]);
        if (outcome.result === "last_owner") throw new DrillError("Replay would remove the final owner. Keep the restore isolated and recover another authorized owner first.");
        if (outcome.result === "ok") purged++;
        else if (outcome.result !== "unchanged") throw new DrillError("Deletion replay failed.");
        await client.query("INSERT INTO public.account_deletion(user_id,deleted_at) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING",[userId,deletedAt]);
      }
      await client.query("COMMIT");
      console.log(`Replayed ${parsed.data.deletions.length} deletion records. Removed ${purged} restored accounts.`);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => { broken = true; });
      throw error;
    } finally { client.release(broken); }
  } finally { await pool.end(); }
}

main().catch((error: unknown) => {
  console.error(error instanceof DrillError ? error.message : "Deletion ledger operation failed. Check the connection, file permissions, and migration.");
  process.exitCode = 1;
});
