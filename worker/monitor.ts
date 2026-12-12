import { createHash } from "node:crypto";
import { request } from "node:http";
import { isIP } from "node:net";
import type { Pool } from "pg";
import { z } from "zod";
import { maxRedirects, observePath, observeSocket, readyPath, totalTimeoutMs, type ObservationRequest } from "../fetch-service/contract";
import { targetUrl } from "../fetch-service/policy";
import { networkMetadata, type NetworkTrace } from "../src/modules/tools/network-report";

type Lease = { id: string; lease_token: string; url: string | null };
type Measurement = { status: number | null; latency: number | null; reason: string | null };
const skipped: Measurement = { status: null, latency: null, reason: null };
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
type Reply = { status: number | undefined; body: string };
type DestinationApproval = { resource_id: string; revision: number; approved_at: string };
type ApprovedDestination = DestinationApproval & { url: string };
const inspectionReply = z.object({
  inspection: z.union([
    z.object({ redirectKey: z.string().regex(/^[0-9a-f]{64}$/).nullable() }),
    networkMetadata,
  ]),
});

function send(token: string, path: string, body?: ObservationRequest, budget?: AbortSignal) {
  return new Promise<Reply & { inspectionCapable: boolean }>((resolve, reject) => {
    const json = body ? JSON.stringify(body) : undefined;
    const client = request({
      socketPath: observeSocket, path, method: body ? "POST" : "GET", agent: false,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(json && { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(json) }),
      },
      signal: budget ?? AbortSignal.timeout(path === readyPath ? 2_000 : totalTimeoutMs + 2_000),
    }, async (response) => {
      try {
        const chunks: Buffer[] = [];
        let bytes = 0;
        for await (const chunk of response as AsyncIterable<Buffer>) {
          bytes += chunk.length;
          if (bytes > 4096) throw new Error("Unexpected fetch reply.");
          chunks.push(chunk);
        }
        resolve({
          status: response.statusCode, body: Buffer.concat(chunks).toString("utf8"),
          inspectionCapable: response.headers["x-netlore-inspection"] === "1",
        });
      } catch (error) { reject(error); }
    });
    client.on("error", reject);
    client.end(json);
  });
}

export function readMeasurement(status: number | undefined, body: string): Measurement {
  if (status !== 200) throw new Error("Fetch service unavailable.");
  const result: unknown = JSON.parse(body);
  if (!result || typeof result !== "object" || !("ok" in result)) throw new Error("Invalid fetch reply.");
  if (result.ok === true && "status" in result && typeof result.status === "number" &&
      Number.isInteger(result.status) && result.status >= 200 && result.status <= 599 &&
      "redirects" in result && result.redirects === 0 &&
      "elapsedMs" in result && typeof result.elapsedMs === "number" &&
      Number.isInteger(result.elapsedMs) && result.elapsedMs >= 0 && result.elapsedMs <= totalTimeoutMs) {
    return { status: result.status, latency: result.elapsedMs, reason: "http" };
  }
  if (result.ok === false && "code" in result && typeof result.code === "string") {
    if (["timeout", "dns_failed", "unreachable"].includes(result.code)) return { ...skipped, reason: result.code };
    if (["invalid_url", "forbidden_destination", "invalid_response", "response_too_large", "unsupported_encoding"].includes(result.code)) {
      return { ...skipped, reason: "not_observed" };
    }
  }
  throw new Error("Invalid fetch reply.");
}

export async function inspectNetwork(
  url: string,
  observe: (target: string, budget?: AbortSignal) => Promise<Reply>,
  approvedRedirect: (key: string) => Promise<ApprovedDestination | null>,
) {
  const trace: NetworkTrace = { hops: [], metadata: null, stop: "unavailable" };
  const destinationApprovals: DestinationApproval[] = [];
  const visited = new Set<string>();
  const budget = AbortSignal.timeout(totalTimeoutMs);
  let target = url;
  let approval: DestinationApproval | undefined;
  let measurement = skipped;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (budget.aborted) break;
    let response: Reply;
    let current: Measurement;
    try {
      response = await observe(target, hop === 0 ? undefined : budget);
      current = readMeasurement(response.status, response.body);
    } catch (error) {
      if (hop === 0) throw error;
      break;
    }
    if (hop === 0) measurement = current;
    if (current.status === null) break;
    const normalized = targetUrl(target);
    if (hop === 0) visited.add(createHash("sha256").update(normalized.href).digest("hex"));
    const host = normalized.hostname;
    trace.hops.push({ host: isIP(host.replace(/^\[|\]$/g, "")) ? null : host, status: current.status });
    if (approval) destinationApprovals.push(approval);
    const parsed = inspectionReply.safeParse(JSON.parse(response.body));
    if (!parsed.success) break;
    const { inspection } = parsed.data;
    if (!("redirectKey" in inspection)) {
      if (redirectStatuses.has(current.status)) break;
      trace.metadata = inspection;
      trace.stop = "complete";
      break;
    }
    if (!redirectStatuses.has(current.status)) break;
    const { redirectKey } = inspection;
    if (!redirectKey) { trace.stop = "invalid_target"; break; }
    if (visited.has(redirectKey)) { trace.stop = "loop"; break; }
    if (hop === maxRedirects) { trace.stop = "limit"; break; }
    const next = await approvedRedirect(redirectKey).catch(() => undefined);
    if (next === undefined) break;
    if (!next) { trace.stop = "approval_required"; break; }
    try {
      if (createHash("sha256").update(targetUrl(next.url).href).digest("hex") !== redirectKey) break;
    } catch { break; }
    visited.add(redirectKey);
    ({ url: target, ...approval } = next);
  }
  return { measurement, trace, destinationApprovals };
}

export function connectMonitor(pool: Pool, worker: string, token: string, inspections: boolean) {
  let ready = false;
  let inspectionReady = false;

  async function setReady(value: boolean, capable = false) {
    ready = value;
    inspectionReady = ready && capable && inspections;
    await pool.query("SELECT netlore_jobs.set_monitor_ready($1,$2)", [worker, value]);
    if (inspections) await pool.query("SELECT netlore_jobs.set_inspection_ready($1,$2)", [worker, inspectionReady]);
  }

  return {
    async refresh() {
      const result = await send(token, readyPath).catch(() => undefined);
      await setReady(result?.status === 204, result?.inspectionCapable);
    },
    async schedule() {
      if (ready) await pool.query("SELECT netlore_jobs.schedule_monitor($1)", [worker]);
    },
    async work() {
      if (!ready) return;
      const { rows: [job] } = await pool.query<Lease>("SELECT * FROM netlore_jobs.claim_monitor($1)", [worker]);
      if (!job) return;
      const identity = [worker, job.id, job.lease_token];
      try {
        let measurement = skipped;
        let trace: NetworkTrace | undefined;
        let destinationApprovals: DestinationApproval[] = [];
        if (job.url) {
          try {
            if (inspectionReady) {
              ({ measurement, trace, destinationApprovals } = await inspectNetwork(job.url,
                (url, budget) => send(token, observePath, { url, redirectMode: "report", inspect: true }, budget),
                async (key) => {
                  const { rows: [row] } = await pool.query<ApprovedDestination>(
                    "SELECT * FROM netlore_jobs.resolve_inspection_redirect($1,$2,$3,$4)", [...identity, key],
                  );
                  return row ?? null;
                },
              ));
            } else {
              const response = await send(token, observePath, { url: job.url, redirectMode: "report" });
              measurement = readMeasurement(response.status, response.body);
            }
          } catch (error) {
            await setReady(false);
            throw error;
          }
        }
        const observed = [...identity, measurement.status, measurement.latency, measurement.reason];
        if (trace) {
          await pool.query("SELECT netlore_jobs.finish_monitor_report($1,$2,$3,$4,$5,$6,$7,$8)",
            [...observed, trace, JSON.stringify(destinationApprovals)]);
        } else {
          await pool.query("SELECT netlore_jobs.finish_monitor($1,$2,$3,$4,$5,$6)", observed);
        }
      } catch (error) {
        await pool.query("SELECT netlore_jobs.fail_claim($1,$2,$3)", identity);
        throw error;
      }
    },
    shutdown: () => setReady(false),
  };
}
