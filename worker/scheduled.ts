import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { acquireWorkerLock, connectQueue } from "./queue";

// Keep every statement on the lock connection. Never reconnect mid-batch.
export async function scheduledBatch(pool: Pool, tick: Date) {
  const deadline = performance.now() + 30_000;
  const client = await pool.connect();
  let disconnected = false;
  const lost = () => { disconnected = true; };
  client.on("error", lost);
  const id = randomUUID();
  try {
    const lock = await acquireWorkerLock(client, true);
    if (lock === "busy") return "busy";
    if (lock !== "acquired") throw new Error("Worker role or grants unavailable");
    const start = await client.query("SELECT netlore_jobs.start_schedule($1,$2) AS started", [id, tick]);
    if (!start.rows[0].started) return "duplicate";
    const queue = connectQueue(client, id, "scheduled");
    let recorded = false;
    let ok = false;
    try {
      await queue.schedule();
      for (let n = 0; n < 8 && performance.now() < deadline; n++) {
        const claim = await queue.claim();
        if (!claim) break;
        try {
          if (!await queue.run(claim)) throw new Error("Lease lost");
        } catch (error) {
          await queue.fail(claim);
          throw error;
        }
      }
      ok = true;
    } finally {
      const result = await client.query("SELECT netlore_jobs.finish_schedule($1,$2) AS recorded", [id, ok]);
      recorded = result.rows[0].recorded;
    }
    if (disconnected || !recorded) throw new Error("Run unconfirmed");
    return "completed";
  } finally {
    client.off("error", lost);
    client.release(true);
  }
}
