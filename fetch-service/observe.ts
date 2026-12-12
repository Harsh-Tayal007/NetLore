import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { FetchFailure, maxRedirects, maxResponseBytes, totalTimeoutMs, type FetchObservation } from "./contract";
import { publicAddress, targetUrl } from "./policy";
import type { FetchTransport, UpstreamResponse } from "./transport";
import { inspectMetadata, metadataBytes } from "./metadata";

const redirects = new Set([301, 302, 303, 307, 308]);
const maxConcurrent = 4;

async function readBounded(response: UpstreamResponse, capture: boolean) {
  const encoding = response.headersDistinct["content-encoding"] ?? [];
  if (encoding.length && (encoding.length !== 1 || encoding[0].toLowerCase() !== "identity")) {
    throw new FetchFailure("unsupported_encoding");
  }
  const length = response.headersDistinct["content-length"]?.[0];
  if (length && Number(length) > maxResponseBytes) throw new FetchFailure("response_too_large");
  let bytes = 0;
  const sample: Buffer[] = [];
  for await (const chunk of response as AsyncIterable<Buffer>) {
    if (capture && bytes < metadataBytes) {
      const end = Math.min(chunk.length, metadataBytes - bytes);
      sample.push(Buffer.from(chunk.subarray(0, end)));
    }
    bytes += chunk.length;
    if (bytes > maxResponseBytes) throw new FetchFailure("response_too_large");
  }
  return Buffer.concat(sample);
}

function redirectKey(response: UpstreamResponse, current: URL) {
  const locations = response.headersDistinct.location;
  if (locations?.length !== 1) return null;
  try {
    return createHash("sha256").update(targetUrl(locations[0], current).href).digest("hex");
  } catch {
    return null;
  }
}

export function createObserver(transport: FetchTransport) {
  let active = 0;
  let minute = -1;
  let day = -1;
  let dailyHops = 0;
  let minuteHops = 0;
  const byHost = new Map<string, number>();

  function admitHop(host: string) {
    const now = performance.now();
    const minuteWindow = Math.floor(now / 60_000);
    const dayWindow = Math.floor(now / 86_400_000);
    if (minute !== minuteWindow) {
      minute = minuteWindow;
      minuteHops = 0;
      byHost.clear();
    }
    if (day !== dayWindow) {
      day = dayWindow;
      dailyHops = 0;
    }
    const hostHops = byHost.get(host) ?? 0;
    if (hostHops >= 12 || minuteHops >= 120 || dailyHops >= 1200) throw new FetchFailure("rate_limited");
    byHost.set(host, hostHops + 1);
    minuteHops++;
    dailyHops++;
  }

  return async function observe(
    url: string, redirectMode?: "report", inspect?: true, cancelled?: AbortSignal,
  ): Promise<FetchObservation> {
    if (active >= maxConcurrent) return { ok: false, code: "busy" };
    active++;
    const controller = new AbortController();
    const signal = cancelled ? AbortSignal.any([controller.signal, cancelled]) : controller.signal;
    const started = performance.now();
    const timer = setTimeout(() => controller.abort(), totalTimeoutMs);
    try {
      let target = targetUrl(url);
      for (let hop = 0; ; hop++) {
        const host = target.hostname.replace(/^\[|\]$/g, "");
        admitHop(host);
        const resolved = isIP(host) ? [host] : await transport.resolve(host, signal);
        signal.throwIfAborted();
        if (!resolved.length) throw new FetchFailure("dns_failed");
        const [pin] = resolved.map(publicAddress);
        const response = await transport.open(target, pin, signal);
        try {
          signal.throwIfAborted();
          const status = response.statusCode ?? 0;
          if (status < 200 || status > 599) throw new FetchFailure("invalid_response");
          if (redirects.has(status)) {
            if (redirectMode === "report") {
              return {
                ok: true, status, redirects: 0, elapsedMs: Math.round(performance.now() - started),
                ...(inspect && { inspection: { redirectKey: redirectKey(response, target) } }),
              };
            }
            const locations = response.headersDistinct.location;
            if (locations?.length !== 1) throw new FetchFailure("invalid_response");
            if (hop >= maxRedirects) throw new FetchFailure("too_many_redirects");
            target = targetUrl(locations[0], target);
            continue;
          }
          const contentType = inspect ? response.headersDistinct["content-type"] : undefined;
          const sample = await readBounded(response, contentType?.length === 1 && /^text\/html(?:\s*;|$)/i.test(contentType[0]));
          signal.throwIfAborted();
          const elapsedMs = Math.round(performance.now() - started);
          const inspection = inspect ? await inspectMetadata(contentType, sample).catch(() => undefined) : undefined;
          signal.throwIfAborted();
          return { ok: true, status, redirects: hop, elapsedMs, ...(inspection && { inspection }) };
        } finally {
          response.destroy();
        }
      }
    } catch (error) {
      const code = signal.aborted ? "timeout" : error instanceof FetchFailure ? error.code : "unreachable";
      return { ok: false, code };
    } finally {
      clearTimeout(timer);
      active--;
    }
  };
}
