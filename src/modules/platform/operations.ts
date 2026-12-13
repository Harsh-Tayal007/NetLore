import type { Pool } from "pg";

type JobKind = "recover_expired_leases" | "observe_resource";
export type OperationsSnapshot = {
  schedule?: { started: string; success: string | null; failure: string | null; running: boolean; ready: boolean } | null;
  measuredAt: string;
  canRetry: boolean;
  fetchReady: boolean;
  queue: { queued: number; running: number; expired: number; dead: number; oldestQueuedAt: string | null };
  lastCompletedAt: string | null;
  lastCheckAt: string | null;
  lastSuccessAt: string | null;
  lastDelivery: { at: string; created: number } | null;
  workers: { id: string; lastSeenAt: string; version: string; state: "recent" | "stale" | "offline" | "stopped" | "failed" }[];
  deadJobs: { id: string; kind: JobKind; attempts: number; maxAttempts: number; errorCode: "lease_expired" | "handler_failed"; finishedAt: string }[];
  recentJobs: { id: string; kind: JobKind; state: "queued" | "running" | "expired" | "done" | "dead"; queuedAt: string; runAt: string }[];
};

export async function readOperations(pool: Pool, sessionId: string) {
  const { rows: [row] } = await pool.query<{ snapshot: OperationsSnapshot | null }>(
    "SELECT public.operations_snapshot($1) AS snapshot", [sessionId],
  );
  if (row.snapshot && process.env.NETLORE_WORKER_MODE === "scheduled") {
    const result = await pool.query("SELECT public.scheduled_worker_status() AS status");
    row.snapshot.schedule = result.rows[0].status;
  }
  return row.snapshot;
}
