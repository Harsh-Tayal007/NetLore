import { Pool } from "pg";
import { bootstrapOwner } from "../src/modules/platform/access";
import { databaseUrl, migrationRole } from "../src/modules/platform/auth/config";

async function main() {
  const [, , handle, ...extra] = process.argv;
  if (extra.length || !handle || !/^[A-Za-z0-9_]{3,30}$/.test(handle)) {
    throw new Error("Usage: npm run owner:bootstrap -- <profile-handle>");
  }
  const connectionString = databaseUrl(process.env.MIGRATION_DATABASE_URL, migrationRole);
  const url = new URL(connectionString);
  if (url.hostname !== "127.0.0.1" || url.search) throw new Error("Use a loopback migration URL without query parameters.");
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  try {
    const { rows: [identity] } = await pool.query<{ role: string; address: string }>(
      "SELECT current_user AS role, host(inet_server_addr()) AS address",
    );
    if (identity.role !== migrationRole || identity.address !== "127.0.0.1") {
      throw new Error("The connection must use the local migration role.");
    }
    const result = await bootstrapOwner(pool, handle);
    if (result === "not_found") throw new Error("The profile handle was not found.");
    if (result !== "ok") throw new Error("Owner bootstrap has already been completed.");
    console.log("Owner role assigned and audited. Verify an authenticator to open admin.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error && /^(Usage:|Use a loopback|The connection|The profile|Owner bootstrap)/.test(error.message)
    ? error.message : "Owner bootstrap failed. Check the local migration database and applied migrations.");
  process.exitCode = 1;
});
