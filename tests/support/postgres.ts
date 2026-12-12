import { Pool } from "pg";
import { databaseUrl, migrationRole, runtimeRole } from "../../src/modules/platform/auth/config";

export async function emptyTestDatabase(ddlValue = process.env.TEST_DATABASE_URL, runtimeValue = process.env.TEST_RUNTIME_DATABASE_URL) {
  const ddlUrl = databaseUrl(ddlValue, migrationRole);
  const runtimeUrl = databaseUrl(runtimeValue, runtimeRole);
  const first = new URL(ddlUrl);
  const second = new URL(runtimeUrl);
  if (first.host !== second.host || first.pathname !== second.pathname || first.search || second.search ||
      !["127.0.0.1", "localhost"].includes(first.hostname) ||
      !/^\/netlore_test(?:_[a-z0-9_]+)?$/.test(first.pathname)) {
    throw new Error("Point both test roles to the same disposable local netlore_test database.");
  }

  const ddl = new Pool({ connectionString: ddlUrl, connectionTimeoutMillis: 3000 });
  const runtime = new Pool({ connectionString: runtimeUrl, connectionTimeoutMillis: 3000 });
  try {
    const { rows: [connection] } = await runtime.query<{ database: string; role: string }>(
      "SELECT current_database() AS database, current_user AS role",
    );
    if (connection.database !== second.pathname.slice(1) || connection.role !== runtimeRole) {
      throw new Error("The runtime connection did not reach the expected disposable database and role.");
    }
    const existing = await ddl.query("SELECT 1 FROM pg_tables WHERE schemaname = 'public' LIMIT 1");
    if (existing.rowCount) throw new Error("The suite requires a fresh, empty test database.");
    return { ddl, runtime };
  } catch (error) {
    await Promise.all([ddl.end(), runtime.end()]);
    throw error;
  }
}
