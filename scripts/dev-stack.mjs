import { spawn } from "node:child_process";
import console from "node:console";
import { statSync } from "node:fs";
import { createServer } from "node:net";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { URL, fileURLToPath } from "node:url";
import { Pool } from "pg";
import { localSettings } from "./local-dev-config.mjs";

const script = fileURLToPath(import.meta.url);
const next = new URL("../node_modules/next/dist/bin/next", import.meta.url);
const mode = process.argv[2];

async function appLive(appPort) {
  try {
    const response = await globalThis.fetch(`http://127.0.0.1:${appPort}/api/health/live`, {
      signal: globalThis.AbortSignal.timeout(4_000), redirect: "error",
    });
    return response.ok && response.headers.get("cache-control") === "no-store" && (await response.json()).status === "ok";
  } catch { return false; }
}

async function requireFreePort(port) {
  await new Promise((resolve, reject) => {
    const socket = createServer();
    socket.once("error", reject);
    socket.listen(port, "127.0.0.1", () => socket.close(resolve));
  }).catch((error) => {
    if (error.code === "EADDRINUSE") throw new Error(`Port ${port} is in use and NetLore liveness could not be verified.`);
    throw error;
  });
}

async function status(appPort) {
  console.log(await appLive(appPort) ? `Next.js liveness ready on port ${appPort}.`
    : `NetLore liveness could not be verified on port ${appPort}.`);

  try { localSettings({ worker: true }); }
  catch (error) { console.log(`Worker startup configuration unavailable. ${error.message}`); }
  let pool;
  try {
    const { migrationUrl } = localSettings({ migrate: true });
    pool = new Pool({ connectionString: migrationUrl, max: 1, connectionTimeoutMillis: 3_000,
      statement_timeout: 3_000, options: "-c default_transaction_read_only=on" });
    const { rows: [row] } = await pool.query(
      `SELECT heartbeat_state, last_seen_at,
        (count(*) FILTER (WHERE heartbeat_state = 'recent') OVER ())::int AS recent
        FROM netlore_jobs.worker_activity ORDER BY (heartbeat_state = 'recent') DESC, last_seen_at DESC LIMIT 1`,
    );
    console.log(row ? `Worker heartbeat: ${row.heartbeat_state} (last seen ${row.last_seen_at.toISOString()}).`
      : "Worker heartbeat: offline (none recorded).");
    if (row?.recent > 1) console.warn(`${row.recent} workers reported recently. Check for a worker left running from before the upgrade.`);
  } catch {
    console.log("Worker heartbeat unavailable. Check the local migration connection and worker queue schema.");
  } finally { await pool?.end(); }
}

async function supervise(commands) {
  const children = new Map();
  let stopped = false;
  let code = 0;
  let deadline;

  function stop(exitCode) {
    if (stopped) return;
    stopped = true;
    code = exitCode;
    for (const child of children.values()) {
      if (child.connected) child.disconnect();
    }
    deadline = setTimeout(() => {
      for (const child of children.values()) {
        if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
        if (process.platform === "win32") {
          const kill = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
          kill.once("error", () => child.kill());
        } else child.kill("SIGKILL");
      }
    }, 25_000);
    deadline.unref();
  }

  const interrupt = () => stop(0);
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    await Promise.all(commands.map(({ label, args, env }) => new Promise((resolve) => {
      const child = spawn(process.execPath, args, { stdio: ["inherit", "inherit", "inherit", "ipc"], env, windowsHide: true });
      children.set(label, child);
      let alreadyRunning = false;
      if (label === "Worker") child.on("message", (message) => {
        alreadyRunning ||= message?.type === "worker.already_running";
      });
      child.on("error", () => {
        console.error(`${label} could not start or communicate with the supervisor.`);
        stop(1);
      });
      child.once("close", (exitCode) => {
        children.delete(label);
        if (!stopped && !(alreadyRunning && exitCode === 0)) {
          console.error(`${label} exited (status ${exitCode ?? "signal"}).`);
          stop(exitCode || 1);
        }
        resolve();
      });
    })));
  } finally {
    clearTimeout(deadline);
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
  process.exitCode = code;
}

async function main() {
  if (mode === "next-child" && process.connected) {
    // On Windows, ChildProcess.kill would terminate the CLI before it drains its server.
    process.once("disconnect", () => process.listenerCount("SIGTERM") ? process.emit("SIGTERM", "SIGTERM") : process.exit(0));
    process.argv = [process.execPath, fileURLToPath(next), "dev", "--hostname", "127.0.0.1", "--port", process.argv[3]];
    await import(next.href);
    return;
  }

  const { appPort, workerUrl } = localSettings({ worker: mode === "worker" || mode === "all" });
  if (mode === "status") return status(appPort);
  if (!["app", "worker", "all"].includes(mode)) throw new Error("Choose app, worker, all, or status.");
  const commands = [];
  if (mode !== "worker") {
    if (mode === "all" && await appLive(appPort)) {
      console.log(`Reusing the existing app on port ${appPort}.`);
    } else {
      await requireFreePort(appPort);
      statSync(next);
      commands.push({ label: "Next.js", args: [script, "next-child", String(appPort)] });
    }
  }
  if (workerUrl) {
    commands.push({ label: "Worker", args: ["--env-file-if-exists=.env.worker.local", "--import", "tsx", "worker/main.ts"],
      env: { ...process.env, WORKER_DATABASE_URL: workerUrl } });
  }
  await supervise(commands);
}

try { await main(); }
catch (error) {
  console.error(error.code === "ENOENT" ? "Next.js is missing. Install the locked project dependencies." : error.message);
  process.exitCode = 1;
}
