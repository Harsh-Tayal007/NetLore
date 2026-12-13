import type { Pool } from "pg";

export async function databaseReady(pool: Pool | null, requireWorker = false) {
  if (!pool) return false;
  try {
    if (requireWorker && process.env.NETLORE_WORKER_MODE === "scheduled") {
      const result = await pool.query("SELECT public.netlore_ready(false) AND (public.scheduled_worker_status()->>'ready')::boolean AS ready");
      return result.rows[0]?.ready === true;
    }
    const result = await pool.query<{ ready: boolean }>(
      "SELECT public.netlore_ready($1) AS ready", [requireWorker],
    );
    return result.rows[0]?.ready === true;
  } catch {
    return false;
  }
}

export function healthResponse(ready: boolean) {
  return Response.json({ status: ready ? "ok" : "unavailable" }, {
    status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" },
  });
}
