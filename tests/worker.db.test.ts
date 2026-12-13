import { createHash, randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { scheduledBatch } from "../worker/scheduled";
import { databaseReady } from "../src/modules/platform/health";
import { createAppDb, withOwner } from "../src/db/database";
import { migrate } from "../src/db/migrations";
import { databaseUrl } from "../src/modules/platform/auth/config";
import { connectQueue, workerRole } from "../worker/queue";
import { readResourceMonitoring } from "../src/modules/directory/monitoring";
import { changeWatch, listNotifications, markNotificationRead, setResourceWatch } from "../src/modules/directory/watchlist";
import { runWorker } from "../worker/run";
import { networkReport } from "../src/modules/tools/network-report";
import { emptyTestDatabase } from "./support/postgres";

let ddl: Pool;
let runtime: Pool;
let worker: Pool;

beforeAll(async () => {
  ({ ddl, runtime } = await emptyTestDatabase());
  const migration = new URL(databaseUrl(process.env.TEST_DATABASE_URL, "netlore_migrator"));
  const connectionString = databaseUrl(process.env.TEST_WORKER_DATABASE_URL, workerRole);
  const target = new URL(connectionString);
  if (target.host !== migration.host || target.pathname !== migration.pathname || target.search) {
    throw new Error("The worker fixture must use the same disposable database as the migration fixture.");
  }
  expect(await migrate(ddl)).toContain("012_worker_queue.sql");
  const grant = await readFile(new URL("../worker/grant.sql", import.meta.url), "utf8");
  await ddl.query(grant);
  worker = new Pool({ connectionString, connectionTimeoutMillis: 3_000 });
  const { rows: [identity] } = await worker.query("SELECT current_user AS role, current_database() AS database");
  expect(identity).toEqual({ role: workerRole, database: target.pathname.slice(1) });
});

beforeEach(async () => {
  await ddl.query(`
    DELETE FROM netlore_jobs.job;
    DELETE FROM netlore_jobs.schedule_status;
    DELETE FROM netlore_jobs.worker_heartbeat;
    DELETE FROM netlore_jobs.monitor_permission;
    UPDATE netlore_jobs.monitor_dispatch SET next_run_at = clock_timestamp() - interval '1 minute';
    UPDATE netlore_jobs.recurring_task SET next_run_at = clock_timestamp() - interval '2 hours', enabled = true;
  `);
});

afterAll(async () => {
  await Promise.all([worker?.end(), runtime?.end(), ddl?.end()]);
});

function queue(id = randomUUID()) {
  return connectQueue(worker, id, "0.0.0-test");
}

async function seedJob(maxAttempts = 5) {
  const { rows: [row] } = await ddl.query<{ id: string }>(`
    INSERT INTO netlore_jobs.job(kind, dedupe_key, max_attempts)
    VALUES ('recover_expired_leases', $1, $2) RETURNING id
  `, [randomUUID(), maxAttempts]);
  return row.id;
}

test("scheduled grants, overlap, bounded claims, replay and failed maintenance readiness", async () => {
  vi.stubEnv("NETLORE_WORKER_MODE", "scheduled");
  const tick = new Date();
  const next = () => new Date(tick.getTime() + 3600000);
  const locker = await worker.connect();
  try {
    await ddl.query(await readFile(new URL("../worker/grant-scheduled.sql", import.meta.url), "utf8"));
    await expect(runtime.query("SELECT netlore_jobs.start_schedule(gen_random_uuid(),now())")).rejects.toMatchObject({code:"42501"});
    await expect(worker.query("SELECT netlore_jobs.claim_monitor(gen_random_uuid())")).rejects.toMatchObject({code:"42501"});
    await expect(scheduledBatch(runtime, tick)).rejects.toMatchObject({code:"42501"});
    expect(await databaseReady(runtime, true)).toBe(false);
    await locker.query("SELECT pg_advisory_lock(1432678297,243947)");
    expect(await scheduledBatch(worker, tick)).toBe("busy");
    await locker.query("SELECT pg_advisory_unlock(1432678297,243947)");
    for (let i=0; i<10; i++) await seedJob();
    const runs = await Promise.all([scheduledBatch(worker, tick), scheduledBatch(worker, tick)]);
    expect(runs.filter(r => r === "completed")).toHaveLength(1);
    expect(await scheduledBatch(worker, tick)).toBe("duplicate");
    expect((await ddl.query("SELECT FROM netlore_jobs.job WHERE state='done'")).rowCount).toBe(8);
    expect(await databaseReady(runtime, true)).toBe(true);
    await ddl.query("REVOKE EXECUTE ON FUNCTION netlore_jobs.run_claim(uuid,uuid,uuid) FROM netlore_worker");
    await expect(scheduledBatch(worker, next())).rejects.toMatchObject({code:"42501"});
    expect((await ddl.query("SELECT FROM netlore_jobs.job WHERE state='queued' AND last_error_code='handler_failed'")).rowCount).toBe(1);
    expect(await databaseReady(runtime, true)).toBe(false);
    await ddl.query(await readFile(new URL("../worker/grant-scheduled.sql", import.meta.url), "utf8"));
    await scheduledBatch(worker, new Date(tick.getTime() + 7200000));
    expect(await databaseReady(runtime, true)).toBe(true);
    await ddl.query("UPDATE netlore_jobs.schedule_status SET succeeded_at=now()-interval '91 minutes', failed_at=NULL");
    expect(await databaseReady(runtime, true)).toBe(false);
  } finally {
    locker.release(true);
    vi.unstubAllEnvs();
    await ddl.query(await readFile(new URL("../worker/grant.sql", import.meta.url), "utf8"));
  }
});

test("the worker gets only queue operations and the web runtime cannot call them", async () => {
  await expect(runtime.query("SELECT netlore_jobs.schedule_due()")).rejects.toMatchObject({ code: "42501" });
  await expect(runtime.query("SELECT * FROM netlore_jobs.worker_activity")).rejects.toMatchObject({ code: "42501" });
  await expect(worker.query("SELECT * FROM netlore_jobs.job")).rejects.toMatchObject({ code: "42501" });
  await expect(worker.query("SELECT netlore_jobs.retry_delay(1)")).rejects.toMatchObject({ code: "42501" });
  await expect(worker.query("SELECT * FROM public.auth_user")).rejects.toMatchObject({ code: "42501" });
  await expect(worker.query("SELECT * FROM public.bookmark")).rejects.toMatchObject({ code: "42501" });
  await expect(ddl.query(`
    INSERT INTO netlore_jobs.job(kind, dedupe_key, payload)
    VALUES ('recover_expired_leases', 'fixture', '{"url":"https://example.invalid"}')
  `)).rejects.toMatchObject({ code: "23514" });
});

test("schedulers skip locked tasks, coalesce missed ticks, and avoid duplicate active jobs", async () => {
  const locker = await ddl.connect();
  try {
    await locker.query("BEGIN");
    await locker.query("SELECT key FROM netlore_jobs.recurring_task FOR UPDATE");
    expect(await queue().schedule()).toBe(0);
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
  }
  expect((await Promise.all(Array.from({ length: 4 }, () => queue().schedule()))).sort()).toEqual([0, 0, 0, 1]);
  const { rows: [scheduled] } = await ddl.query(`
    SELECT next_run_at > clock_timestamp() AS advanced FROM netlore_jobs.recurring_task
  `);
  expect(scheduled.advanced).toBe(true);
  await ddl.query("UPDATE netlore_jobs.recurring_task SET next_run_at = clock_timestamp() - interval '1 second'");
  expect(await queue().schedule()).toBe(0);
  await expect(ddl.query(`
    INSERT INTO netlore_jobs.job(kind, dedupe_key) SELECT kind, dedupe_key FROM netlore_jobs.job
  `)).rejects.toMatchObject({ code: "23505" });
});

test("concurrent claims allocate one lease per job and fence the wrong or replayed token", async () => {
  await seedJob();
  await seedJob();
  const workers = [queue(), queue(), queue()];
  const results = await Promise.all(workers.map(async (client) => ({ client, claim: await client.claim() })));
  const claimed = results.flatMap(({ client, claim }) => claim ? [{ client, claim }] : []);
  expect(claimed).toHaveLength(2);
  expect(new Set(claimed.map(({ claim }) => claim.id)).size).toBe(2);
  expect(new Set(claimed.map(({ claim }) => claim.lease_token)).size).toBe(2);
  const { client, claim } = claimed[0];
  expect(await queue().run(claim)).toBe(false);
  expect(await client.fail({ ...claim, lease_token: randomUUID() })).toBe(false);
  expect(await client.run(claim)).toBe(true);
  expect(await client.run(claim)).toBe(false);
  expect(await client.fail(claim)).toBe(false);
});

test("failure backs off, fences the old lease, and marks a final failure dead", async () => {
  const id = await seedJob(2);
  const client = queue();
  const first = await client.claim();
  expect(first?.id).toBe(id);
  expect(await client.fail(first!)).toBe(true);
  const { rows: [retry] } = await ddl.query(`
    SELECT state, attempts, last_error_code, lease_token,
        run_at BETWEEN clock_timestamp() + interval '3 seconds' AND clock_timestamp() + interval '5 seconds' AS backoff
    FROM netlore_jobs.job WHERE id = $1
  `, [id]);
  expect(retry).toEqual({ state: "queued", attempts: 1, last_error_code: "handler_failed", lease_token: null, backoff: true });
  expect(await client.claim()).toBeNull();
  await ddl.query("UPDATE netlore_jobs.job SET run_at = clock_timestamp() WHERE id = $1", [id]);
  const final = await client.claim();
  expect(final?.lease_token).not.toBe(first!.lease_token);
  expect(await client.run(first!)).toBe(false);
  expect(await client.fail(final!)).toBe(true);
  const { rows: [dead] } = await ddl.query(`
    SELECT state, attempts, finished_at IS NOT NULL AS finished, lease_owner FROM netlore_jobs.job WHERE id = $1
  `, [id]);
  expect(dead).toEqual({ state: "dead", attempts: 2, finished: true, lease_owner: null });
  expect(await client.claim()).toBeNull();
});

test("crash recovery is atomic and requeues or dead-letters expired attempts exactly once", async () => {
  const retryId = await seedJob();
  const deadId = await seedJob(1);
  const crashed = queue();
  const first = await crashed.claim();
  const second = await crashed.claim();
  expect([first?.id, second?.id].sort()).toEqual([retryId, deadId].sort());
  await ddl.query("UPDATE netlore_jobs.job SET lease_expires_at = clock_timestamp() - interval '1 second'");
  expect(await crashed.run(first!)).toBe(false);
  expect(await crashed.fail(second!)).toBe(false);

  const id = randomUUID();
  const replacement = queue(id);
  expect(await replacement.schedule()).toBe(1);
  const recovery = await replacement.claim();
  const tx = await worker.connect();
  try {
    await tx.query("BEGIN");
    const { rows } = await tx.query("SELECT netlore_jobs.run_claim($1, $2, $3) AS applied",
      [id, recovery!.id, recovery!.lease_token]);
    expect(rows[0].applied).toBe(true);
  } finally {
    await tx.query("ROLLBACK");
    tx.release();
  }
  expect((await ddl.query("SELECT state FROM netlore_jobs.job WHERE id = $1", [retryId])).rows[0].state).toBe("running");
  expect(await replacement.run(recovery!)).toBe(true);
  expect(await replacement.run(recovery!)).toBe(false);
  const { rows } = await ddl.query(
    "SELECT id, state, attempts, last_error_code FROM netlore_jobs.job WHERE id = ANY($1::uuid[])", [[retryId, deadId]],
  );
  expect(rows).toEqual(expect.arrayContaining([
    { id: retryId, state: "queued", attempts: 1, last_error_code: "lease_expired" },
    { id: deadId, state: "dead", attempts: 1, last_error_code: "lease_expired" },
  ]));
});

test("heartbeats report recent, stale, and offline age without implying job success", async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of ids) await queue(id).heartbeat();
  await ddl.query("UPDATE netlore_jobs.worker_heartbeat SET started_at = started_at - interval '1 hour'");
  await ddl.query("UPDATE netlore_jobs.worker_heartbeat SET last_seen_at = last_seen_at - interval '100 seconds' WHERE worker_id = $1", [ids[1]]);
  await ddl.query("UPDATE netlore_jobs.worker_heartbeat SET last_seen_at = last_seen_at - interval '200 seconds' WHERE worker_id = $1", [ids[2]]);
  const { rows } = await ddl.query("SELECT worker_id, heartbeat_state FROM netlore_jobs.worker_activity");
  expect(Object.fromEntries(rows.map(({ worker_id, heartbeat_state }) => [worker_id, heartbeat_state]))).toEqual({
    [ids[0]]: "recent", [ids[1]]: "stale", [ids[2]]: "offline",
  });
  await queue(ids[1]).heartbeat();
  expect((await ddl.query("SELECT heartbeat_state FROM netlore_jobs.worker_activity WHERE worker_id = $1", [ids[1]])).rows[0].heartbeat_state)
    .toBe("recent");
  expect((await ddl.query("SELECT count(*)::int AS count FROM netlore_jobs.job")).rows[0].count).toBe(0);
});

test("the worker loop schedules and finishes real maintenance and drains on shutdown", async () => {
  const stop = new AbortController();
  const reports: string[] = [];
  const running = runWorker(queue(), stop.signal, (event) => reports.push(event));
  try {
    let done = false;
    for (let retry = 0; retry < 50 && !done; retry++) {
      await delay(30);
      const { rows: [state] } = await ddl.query(`
        SELECT EXISTS(SELECT FROM netlore_jobs.job WHERE state = 'done') AND
            EXISTS(SELECT FROM netlore_jobs.worker_activity WHERE heartbeat_state = 'recent') AS done
      `);
      done = state.done;
    }
    expect(done).toBe(true);
    expect(reports).toEqual([]);
  } finally {
    stop.abort();
    await running;
  }
});

test("dev:all reuses a healthy app and a locked worker, which records a clean stop", async () => {
  const spawnWorker = () => fork("worker/main.ts", {
    execArgv: ["--import", "tsx"],
    env: { ...process.env, WORKER_DATABASE_URL: process.env.TEST_WORKER_DATABASE_URL,
      NETLORE_FETCH_EGRESS_VERIFIED: "0", NETLORE_NETWORK_TOOLS_ENABLED: "0" },
    silent: true,
  });
  const child = spawnWorker();
  const exit = once(child, "exit", { signal: AbortSignal.timeout(8_000) });
  const events: string[] = [];
  child.stdout?.setEncoding("utf8").on("data", (output: string) => events.push(output));
  let healthChecks = 0;
  const server = createServer((request, response) => {
    if (request.url === "/api/health/live") healthChecks++;
    response.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "application/json" });
    response.end('{"status":"ok"}');
  });
  let started = false;
  try {
    for (let attempt = 0; attempt < 80 && !started; attempt++) {
      await delay(40);
      started = events.join("").includes('"event":"worker.started"');
    }
    expect(started).toBe(true);
    const { rows: [row] } = await ddl.query("SELECT heartbeat_state FROM netlore_jobs.worker_activity");
    expect(row.heartbeat_state).toBe("recent");
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a loopback health server.");
    const origin = "http://127.0.0.1:" + address.port;
    const supervisor = fork("scripts/dev-stack.mjs", ["all"], {
      execArgv: [], silent: true,
      env: { ...process.env, NODE_ENV: "development", DATABASE_URL: process.env.TEST_RUNTIME_DATABASE_URL,
        WORKER_DATABASE_URL: process.env.TEST_WORKER_DATABASE_URL, APP_ORIGIN: origin, BETTER_AUTH_URL: origin,
        BETTER_AUTH_SECRET: "disposable-worker-supervisor-fixture", NETLORE_FETCH_EGRESS_VERIFIED: "0",
        NETLORE_NETWORK_TOOLS_ENABLED: "0" },
    });
    const reuse: string[] = [];
    supervisor.stdout?.setEncoding("utf8").on("data", (output: string) => reuse.push(output));
    try {
      expect(await once(supervisor, "close", { signal: AbortSignal.timeout(5_000) })).toEqual([0, null]);
    } finally { if (supervisor.exitCode === null && !supervisor.signalCode) supervisor.kill(); }
    expect(reuse.join("")).toContain("Reusing the existing app");
    expect(reuse.join("")).toContain('"event":"worker.already_running"');
    expect(healthChecks).toBe(1);
    expect((await ddl.query("SELECT worker_id FROM netlore_jobs.worker_activity")).rowCount).toBe(1);
  } finally {
    server.close();
    if (child.connected) child.disconnect();
    try { expect(await exit).toEqual([0, null]); }
    finally { if (child.exitCode === null && !child.signalCode) child.kill(); }
  }
  expect(events.join("")).toContain('"event":"worker.stopped"');
  expect((await ddl.query("SELECT heartbeat_state FROM netlore_jobs.worker_activity")).rows).toEqual([{ heartbeat_state: "stopped" }]);
}, 10_000);

async function monitoredResource(label: string, state = "published", approved = true) {
  const host = `${label}.example.org`;
  const { rows: [resource] } = await ddl.query<{ resource_id: string }>(`
    WITH added AS (
      INSERT INTO public.resource(slug, canonical_url, host, title, description, state, current_revision_no)
      VALUES ($1, $2, $3, 'Monitoring fixture', 'Public monitoring fixture', $4, 1) RETURNING id
    )
    INSERT INTO public.resource_revision(resource_id, revision_no, editorial_snapshot, summary)
    SELECT id, 1, '{"schemaVersion":1}', 'Monitoring fixture' FROM added RETURNING resource_id
  `, [label, `https://${host}/`, host, state]);
  if (approved) await ddl.query(`
    INSERT INTO netlore_jobs.monitor_permission(resource_id, revision, expires_at)
    VALUES ($1, 1, clock_timestamp() + interval '3 days')
  `, [resource.resource_id]);
  return resource.resource_id;
}

async function readyMonitor() {
  const workerId = randomUUID();
  await queue(workerId).heartbeat();
  await worker.query("SELECT netlore_jobs.set_monitor_ready($1,true)", [workerId]);
  return workerId;
}

async function monitorLease(workerId: string) {
  const { rows: [job] } = await worker.query<{ id: string; lease_token: string; url: string | null }>(
    "SELECT * FROM netlore_jobs.claim_monitor($1)", [workerId],
  );
  return job;
}

async function completeMonitor(workerId: string, job: { id: string; lease_token: string }, status: number) {
  const { rows: [result] } = await worker.query(
    "SELECT netlore_jobs.finish_monitor($1,$2,$3,$4,42,'http') AS applied", [workerId, job.id, job.lease_token, status],
  );
  return result.applied;
}

test("monitoring dispatch requires worker readiness, approved publication, and a separate observation claim", async () => {
  const visible = await monitoredResource("monitor-visible");
  await monitoredResource("monitor-hidden", "unpublished");
  await monitoredResource("monitor-unapproved", "published", false);
  const inactive = randomUUID();
  await queue(inactive).heartbeat();
  await worker.query("SELECT netlore_jobs.schedule_monitor($1)", [inactive]);
  expect(await monitorLease(inactive)).toBeUndefined();
  const active = await readyMonitor();
  await Promise.all([1, 2, 3].map(() => worker.query("SELECT netlore_jobs.schedule_monitor($1)", [active])));
  expect(await queue(active).claim()).toBeNull();
  const job = await monitorLease(active);
  expect(job?.url).toBe("https://monitor-visible.example.org/");
  expect(await monitorLease(active)).toBeUndefined();
  await ddl.query("UPDATE public.resource SET state = 'unpublished' WHERE id = $1", [visible]);
  expect(await completeMonitor(active, job, 200)).toBe(true);
  expect(await readResourceMonitoring(runtime, visible, 1)).toEqual({ summary: null, history: [] });
  expect((await ddl.query("SELECT count(*)::int AS count FROM netlore_jobs.health_check WHERE resource_id = $1", [visible])).rows[0].count).toBe(0);
});

test("inspection lookup requires a live worker, fenced lease, and a currently approved published revision", async () => {
  const visible = await monitoredResource("inspection-aaa");
  const target = await monitoredResource("inspection-next");
  await monitoredResource("inspection-denied", "published", false);
  const active = await readyMonitor();
  const ready = async () => (await runtime.query("SELECT public.network_tools_ready() AS ready")).rows[0].ready;
  const read = async () => (await runtime.query("SELECT public.read_network_inspection('inspection-aaa') AS report")).rows[0].report;
  expect(await ready()).toBe(false);
  await worker.query("SELECT netlore_jobs.set_inspection_ready($1,true)", [active]);
  expect(await ready()).toBe(true);
  expect(await read()).toBeNull();

  await worker.query("SELECT netlore_jobs.schedule_monitor($1)", [active]);
  const first = await monitorLease(active);
  const second = await monitorLease(active);
  const job = first.url?.includes("inspection-aaa.") ? first : second;
  expect(job.url).toBe("https://inspection-aaa.example.org/");
  const resolve = async (url: string, token = job.lease_token) => {
    const key = createHash("sha256").update(url).digest("hex");
    return (await worker.query("SELECT netlore_jobs.approved_inspection_redirect($1,$2,$3,$4) AS url",
      [active, job.id, token, key])).rows[0].url;
  };
  const expected = "https://inspection-next.example.org/";
  expect(await resolve(expected)).toBe(expected);
  expect(await resolve(expected, randomUUID())).toBeNull();
  expect(await resolve(expected + "?private=1")).toBeNull();
  expect(await resolve("https://inspection-denied.example.org/")).toBeNull();
  await ddl.query("UPDATE public.resource SET state = 'unpublished' WHERE id = $1", [target]);
  expect(await resolve(expected)).toBeNull();

  const trace = { hops: [{ host: "inspection-aaa.example.org", status: 302 }], metadata: null, stop: "approval_required" };
  const store = async (token: string) => (await worker.query(
    "SELECT netlore_jobs.finish_monitor_inspection($1,$2,$3,302,42,'http',$4) AS applied",
    [active, job.id, token, trace],
  )).rows[0].applied;
  expect(await store(randomUUID())).toBe(false);
  expect(await store(job.lease_token)).toBe(true);
  expect(await store(job.lease_token)).toBe(false);
  expect(networkReport.parse(await read())).toMatchObject({ status: 302, latency: 42, trace });
  await expect(runtime.query("SELECT trace FROM netlore_jobs.resource_inspection")).rejects.toMatchObject({ code: "42501" });
  await expect(worker.query("SELECT public.read_network_inspection('inspection-aaa')")).rejects.toMatchObject({ code: "42501" });
  await ddl.query("UPDATE netlore_jobs.worker_heartbeat SET inspection_ready_at = clock_timestamp() - interval '76 seconds'");
  expect(await ready()).toBe(false);
  expect(await read()).toBeNull();
  await worker.query("SELECT netlore_jobs.set_inspection_ready($1,true)", [active]);
  await ddl.query("DELETE FROM netlore_jobs.monitor_permission WHERE resource_id = $1", [visible]);
  expect(await read()).toBeNull();
});

test("public redirect reports require the recorded destination approval and project only public fields", async () => {
  const origin = await monitoredResource("trace-origin");
  const destination = await monitoredResource("trace-target");
  const active = await readyMonitor();
  await worker.query("SELECT netlore_jobs.set_inspection_ready($1,true)", [active]);
  await ddl.query("SELECT netlore_jobs.enqueue_monitor($1, 1, 'trace-origin.example.org', clock_timestamp())", [origin]);
  const job = await monitorLease(active);
  const url = "https://trace-target.example.org/";
  const key = createHash("sha256").update(url).digest("hex");
  const resolve = "SELECT * FROM netlore_jobs.resolve_inspection_redirect($1,$2,$3,$4)";
  await expect(runtime.query(resolve, [active, job.id, job.lease_token, key])).rejects.toMatchObject({ code: "42501" });
  expect((await worker.query(resolve, [active, job.id, randomUUID(), key])).rows).toHaveLength(0);
  const { rows: [{ url: resolved, ...approval }] } = await worker.query(resolve, [active, job.id, job.lease_token, key]);
  expect(resolved).toBe(url);
  expect(approval).toMatchObject({ resource_id: destination, revision: 1 });

  const safeTrace = {
    stop: "complete", metadata: { contentType: "text/html", title: "Destination title", description: null },
    hops: [{ host: "trace-origin.example.org", status: 302 }, { host: "trace-target.example.org", status: 200 }],
  };
  const trace = { ...safeTrace, redirectKey: key, hops: [safeTrace.hops[0], { ...safeTrace.hops[1], url }] };
  const finish = "SELECT netlore_jobs.finish_monitor_report($1,$2,$3,302,42,'http',$4,$5) AS done";
  const read = async () => (await runtime.query("SELECT public.read_network_inspection('trace-origin') AS report")).rows[0].report;
  expect((await worker.query(finish, [active, job.id, randomUUID(), trace, JSON.stringify([approval])])).rows[0].done).toBe(false);
  expect((await worker.query(finish, [active, job.id, job.lease_token, trace, JSON.stringify([approval])])).rows[0].done).toBe(true);
  expect((await worker.query(finish, [active, job.id, job.lease_token, trace, JSON.stringify([approval])])).rows[0].done).toBe(false);
  expect(await read()).toMatchObject({ trace: safeTrace });
  expect((await read()).trace).toEqual(safeTrace);
  await expect(worker.query("SELECT * FROM netlore_jobs.inspection_destination")).rejects.toMatchObject({ code: "42501" });
  await expect(runtime.query("SELECT * FROM netlore_jobs.inspection_destination")).rejects.toMatchObject({ code: "42501" });

  await ddl.query("UPDATE public.resource SET state = 'unpublished' WHERE id = $1", [destination]);
  expect(await read()).toBeNull();
  await ddl.query("UPDATE public.resource SET state = 'published' WHERE id = $1", [destination]);
  await ddl.query("UPDATE netlore_jobs.monitor_permission SET approved_at = clock_timestamp() WHERE resource_id = $1", [destination]);
  expect(await read()).toBeNull();
  expect((await readResourceMonitoring(runtime, origin, 1)).history[0].status).toBe(302);
});

test("observations are idempotent and sustained 403/429 responses are blocked rather than gone", async () => {
  const resource = await monitoredResource("monitor-transition");
  const id = await readyMonitor();
  const db = createAppDb(runtime);
  const watching = randomUUID();
  const paused = randomUUID();
  await ddl.query(`
    INSERT INTO public.auth_user(id, name, email, email_verified)
    VALUES ($1, 'Watcher', 'watching@example.test', false), ($2, 'Paused watcher', 'paused@example.test', false)
  `, [watching, paused]);
  expect(await setResourceWatch(db, watching, "monitor-transition", true)).toBe(true);
  expect(await setResourceWatch(db, paused, "monitor-transition", true)).toBe(true);
  await changeWatch(db, paused, resource, "pause");

  async function run(status: number, rollbackFirst = false) {
    await ddl.query(`
      UPDATE netlore_jobs.job SET enqueued_at = clock_timestamp() - interval '16 hours',
        finished_at = clock_timestamp() - interval '16 hours'
      WHERE kind = 'observe_resource' AND state = 'done';
      UPDATE netlore_jobs.monitor_dispatch SET next_run_at = clock_timestamp() - interval '1 second';
    `);
    await worker.query("SELECT netlore_jobs.schedule_monitor($1)", [id]);
    const job = await monitorLease(id);
    if (rollbackFirst) {
      const transaction = await worker.connect();
      try {
        await transaction.query("BEGIN");
        await transaction.query("SELECT netlore_jobs.finish_monitor($1,$2,$3,$4,42,'http')",
          [id, job.id, job.lease_token, status]);
      } finally {
        await transaction.query("ROLLBACK");
        transaction.release();
      }
      expect((await listNotifications(db, watching)).rows).toEqual([]);
    }
    expect(await completeMonitor(id, job, status)).toBe(true);
    expect(await completeMonitor(id, job, status)).toBe(false);
  }

  await run(403);
  await run(429);
  await run(403);
  let record = await readResourceMonitoring(runtime, resource, 1);
  expect(record.summary?.state).toBe("unknown");
  expect(record.history.map((item) => item.outcome)).toEqual(["blocked", "blocked", "blocked"]);
  expect((await listNotifications(db, watching)).rows).toEqual([]);

  // Age the first observations in this isolated fixture to test the 24-hour threshold.
  await ddl.query(`
    UPDATE netlore_jobs.resource_health SET candidate_since = clock_timestamp() - interval '25 hours' WHERE resource_id = $1
  `, [resource]);
  await ddl.query(`
    UPDATE netlore_jobs.health_check SET checked_at = checked_at - interval '25 hours' WHERE resource_id = $1
  `, [resource]);
  await run(429, true);
  expect((await readResourceMonitoring(runtime, resource, 1)).summary?.state).toBe("blocked");
  const received = (await listNotifications(db, watching)).rows;
  expect(received).toHaveLength(1);
  expect(received[0]).toMatchObject({ resourceId: resource, revision: 1, state: "blocked", readAt: null });
  expect((await listNotifications(db, paused)).rows).toEqual([]);
  await ddl.query("UPDATE netlore_jobs.resource_health SET state='unknown', last_changed_at=NULL WHERE resource_id=$1", [resource]);
  await ddl.query("UPDATE netlore_jobs.resource_health SET state='blocked', last_changed_at=last_checked_at WHERE resource_id=$1", [resource]);
  expect((await listNotifications(db, watching)).rows).toEqual(received);
  expect((await ddl.query(`
    SELECT notifications_created FROM netlore_jobs.health_check WHERE resource_id=$1 ORDER BY checked_at DESC LIMIT 1
  `, [resource])).rows[0].notifications_created).toBe(1);
  expect((await runtime.query("SELECT * FROM public.notification")).rows).toEqual([]);
  await markNotificationRead(db, paused, received[0].id);
  expect((await listNotifications(db, watching)).rows[0].readAt).toBeNull();
  await markNotificationRead(db, watching, received[0].id);
  const readAt = (await listNotifications(db, watching)).rows[0].readAt;
  expect(readAt).toBeInstanceOf(Date);
  await markNotificationRead(db, watching, received[0].id);
  expect((await listNotifications(db, watching)).rows[0].readAt).toEqual(readAt);
  await expect(withOwner(db, watching, (tx) =>
    tx.updateTable("notification").set({ state: "up" }).where("id", "=", received[0].id).execute(),
  )).rejects.toMatchObject({ code: "42501" });
  await run(200);
  expect((await listNotifications(db, watching)).rows).toHaveLength(1);
  record = await readResourceMonitoring(runtime, resource, 1);
  expect(record.summary?.state).toBe("blocked");
  expect(record.history[0]).toMatchObject({ outcome: "up", status: 200 });
  expect(await readResourceMonitoring(runtime, resource, 2)).toEqual({ summary: null, history: [] });
  await ddl.query("UPDATE public.resource SET state = 'unpublished' WHERE id = $1", [resource]);
  expect(await readResourceMonitoring(runtime, resource, 1)).toEqual({ summary: null, history: [] });
  expect((await listNotifications(db, watching)).rows).toEqual([]);
});
