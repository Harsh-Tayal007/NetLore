import { Pool } from "pg";
import { migrate } from "../src/db/migrations";
import { databaseUrl, migrationRole } from "../src/modules/platform/auth/config";

async function main() {
  const pool = new Pool({
    connectionString: databaseUrl(process.env.MIGRATION_DATABASE_URL, migrationRole),
    max: 1,
    connectionTimeoutMillis: 5000,
  });
  try {
    const applied = await migrate(pool);
    for (const version of applied) console.log(`Applied ${version}`);
    if (!applied.length) console.log("Database migrations are current.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error && /^(Use a PostgreSQL URL|A valid PostgreSQL|Migration \d{3}_|Applied migration history)/.test(error.message)
    ? error.message
    : "Database migration failed. Check the migration credentials and PostgreSQL connection.";
  console.error(message);
  process.exitCode = 1;
});
