import { setTimeout as delay } from "node:timers/promises";
import type { JobQueue } from "./queue";
import type { connectMonitor } from "./monitor";

export const workerConcurrency = 2;
export const heartbeatMs = 30_000;
const pollMs = 2_000;

type WorkerEvent = "worker.heartbeat_failed" | "worker.scheduler_failed" | "worker.claim_failed"
  | "worker.job_failed" | "worker.lease_lost" | "worker.retry_write_failed" | "worker.monitor_failed";

export async function runWorker(queue: JobQueue, stop: AbortSignal, report: (event: WorkerEvent) => void,
  monitor?: ReturnType<typeof connectMonitor>) {
  async function sleep(ms: number) {
    try { await delay(ms, undefined, { signal: stop }); }
    catch (error) {
      if (!stop.aborted) throw error;
    }
  }

  async function pulse() {
    while (!stop.aborted) {
      try { await queue.heartbeat(); }
      catch { report("worker.heartbeat_failed"); }
      try { await monitor?.refresh(); }
      catch { report("worker.monitor_failed"); }
      await sleep(heartbeatMs);
    }
  }

  async function work() {
    if (stop.aborted) return;
    let job;
    try { job = await queue.claim(); }
    catch { report("worker.claim_failed"); return; }
    if (!job) {
      if (stop.aborted) return;
      try { await monitor?.work(); }
      catch { report("worker.monitor_failed"); }
      return;
    }
    try {
      if (!await queue.run(job)) report("worker.lease_lost");
    } catch {
      report("worker.job_failed");
      try {
        if (!await queue.fail(job)) report("worker.lease_lost");
      } catch { report("worker.retry_write_failed"); }
    }
  }

  async function poll() {
    while (!stop.aborted) {
      try { await queue.schedule(); }
      catch { report("worker.scheduler_failed"); }
      try { await monitor?.schedule(); }
      catch { report("worker.monitor_failed"); }
      await Promise.all(Array.from({ length: workerConcurrency }, () => work()));
      await sleep(pollMs);
    }
  }

  try { await Promise.all([pulse(), poll()]); }
  finally { await monitor?.shutdown(); }
}
