import type { Pool } from "pg";

export const workerRole = "netlore_worker";
type Claim = { id: string; lease_token: string };

export function connectQueue(pool: Pool, worker: string, version: string) {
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
