import type { Pool, PoolClient } from "pg";

export const workerRole = "netlore_worker";
type Claim = { id: string; lease_token: string };

export async function acquireWorkerLock(lock: PoolClient, scheduled = false) {
  const { rows: [identity] } = await lock.query<{ allowed: boolean; lifecycle: boolean }>(`
    SELECT current_user = $1 AND session_user = $1 AND NOT r.rolsuper AND NOT r.rolcreaterole
      AND NOT r.rolcreatedb AND NOT r.rolreplication AND NOT r.rolbypassrls
      AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid) AS allowed,
      COALESCE(has_function_privilege(to_regprocedure($2), 'EXECUTE'), false) AS lifecycle
    FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
  `, [workerRole, scheduled ? "netlore_jobs.start_schedule(uuid,timestamptz)" : "netlore_jobs.end_worker(uuid,boolean)"]);
  if (!identity?.allowed) return "disallowed_database_role";
  if (!identity.lifecycle) return "lifecycle_unavailable";
  const { rows: [lease] } = await lock.query<{ acquired: boolean }>(
    "SELECT pg_try_advisory_lock(1432678297, 243947) AS acquired",
  );
  return lease.acquired ? "acquired" : "busy";
}

export function connectQueue(pool: Pool | PoolClient, worker: string, version: string) {
  return {
    async heartbeat() {
      await pool.query("SELECT netlore_jobs.record_heartbeat($1, $2)", [worker, version]);
    },
    async schedule() {
      const { rows } = await pool.query<{ count: number }>("SELECT netlore_jobs.schedule_due() AS count");
      return rows[0].count;
    },
    async claim() {
      const { rows } = await pool.query<Claim>("SELECT * FROM netlore_jobs.claim($1)", [worker]);
      return rows[0] ?? null;
    },
    async run({ id, lease_token }: Claim) {
      const { rows } = await pool.query<{ applied: boolean }>(
        "SELECT netlore_jobs.run_claim($1, $2, $3) AS applied", [worker, id, lease_token],
      );
      return rows[0].applied;
    },
    async fail({ id, lease_token }: Claim) {
      const { rows } = await pool.query<{ applied: boolean }>(
        "SELECT netlore_jobs.fail_claim($1, $2, $3) AS applied", [worker, id, lease_token],
      );
      return rows[0].applied;
    },
  };
}

export type JobQueue = ReturnType<typeof connectQueue>;
