import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { migrate, migrationPlan, migrationStatus } from "../src/db/migrations";

async function grantsCurrent(pool: Pool, sql: string) {
  // Keep the checked signatures tied to the actual grant script, including overloads.
  const signatures = sql.match(/netlore_jobs\.\w+\([^()]*\)/g);
  if (!signatures?.length) throw new Error("Worker grant signatures unavailable.");
  const { rows: [result] } = await pool.query(`
    SELECT has_schema_privilege('netlore_worker','netlore_jobs','USAGE')
      AND bool_and(has_function_privilege('netlore_worker', signature, 'EXECUTE')) AS ready
    FROM unnest($1::text[]) AS signature`, [signatures]);
  return result.ready === true;
}

export async function prepareDatabase(pool: Pool, backup: () => Promise<void>, inspect = false) {
  const plan = await migrationPlan(pool);
  if (!plan.matches) throw new Error("Applied migration history differs from the checked-in SQL.");
  const pending = plan.expected - plan.applied;
  const sql = await readFile(new URL("../worker/grant.sql", import.meta.url), "utf8");
  const { rows: [role] } = await pool.query(`
    SELECT EXISTS (SELECT FROM pg_roles r WHERE rolname='netlore_worker' AND rolcanlogin
      AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
      AND has_database_privilege(r.oid, current_database(), 'CONNECT')) AS valid`);
  if (!role.valid) throw new Error("Provision the dedicated unprivileged worker login with database access first.");
  if (inspect) return { ...plan, pending, grants: pending ? null : await grantsCurrent(pool, sql) };
  if (pending) {
    if (!plan.empty) {
      const { rowCount } = await pool.query(`SELECT FROM pg_stat_activity WHERE datname=current_database()
        AND usename IN ('netlore_runtime','netlore_worker') LIMIT 1`);
      if (rowCount) throw new Error("Stop the app and worker before upgrading the local database.");
      await backup();
    }
    await migrate(pool);
    if (!(await migrationStatus(pool)).current) throw new Error("Migration verification failed.");
  }
  const refresh = !await grantsCurrent(pool, sql);
  if (refresh) {
    await pool.query(sql);
    if (!await grantsCurrent(pool, sql)) throw new Error("Worker grant verification failed.");
  }
  return { ...plan, applied: plan.expected, pending: 0, grants: true, refreshed: refresh };
}
