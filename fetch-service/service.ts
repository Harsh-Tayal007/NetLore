import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { FetchFailure, maxRequestBytes, maxUrlBytes, observePath, readyPath, type FetchObservation, type ObservationRequest } from "./contract";

async function readRequest(request: IncomingMessage): Promise<ObservationRequest> {
  if (request.headers["content-type"] !== "application/json" || request.headers["content-encoding"] !== undefined ||
      Number(request.headers["content-length"]) > maxRequestBytes) throw new FetchFailure("invalid_request");

  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > maxRequestBytes) throw new FetchFailure("invalid_request");
    chunks.push(chunk);
  }
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  if (typeof value !== "object" || !value || !("url" in value) ||
      Object.keys(value).some((key) => key !== "url" && key !== "redirectMode" && key !== "inspect") ||
      ("redirectMode" in value && value.redirectMode !== "report") ||
      ("inspect" in value && (value.inspect !== true || !("redirectMode" in value))) ||
      typeof value.url !== "string" || Buffer.byteLength(value.url) > maxUrlBytes) throw new FetchFailure("invalid_request");
  return "redirectMode" in value
    ? { url: value.url, redirectMode: "report", ...("inspect" in value && { inspect: true }) }
    : { url: value.url };
}

function reply(response: ServerResponse, status: number, result: FetchObservation) {
  if (response.destroyed) return;
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "close",
  }).end(JSON.stringify(result));
}

export function createFetchServer(token: string, observe: (
  url: string, redirectMode?: "report", inspect?: true, signal?: AbortSignal,
) => Promise<FetchObservation>) {
  const expected = Buffer.from(`Bearer ${token}`);
  const server = createServer({
    maxHeaderSize: 4 * 1024,
    headersTimeout: 5_000,
    requestTimeout: 5_000,
    connectionsCheckingInterval: 1_000,
  }, async (request, response) => {
    const auth = request.headersDistinct.authorization ?? [];
    const supplied = Buffer.from(auth[0] ?? "");
    if (auth.length !== 1 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      reply(response, 401, { ok: false, code: "unauthorized" });
      return;
    }
    if (request.method === "GET" && request.url === readyPath) {
      response.writeHead(204, { "Cache-Control": "no-store", Connection: "close", "X-NetLore-Inspection": "1" }).end();
      return;
    }
    if (request.method !== "POST" || request.url !== observePath) {
      reply(response, 404, { ok: false, code: "invalid_request" });
      return;
    }
    let input: ObservationRequest;
    try { input = await readRequest(request); }
    catch {
      reply(response, 400, { ok: false, code: "invalid_request" });
      return;
    }
    try {
      const cancelled = new AbortController();
      response.once("close", () => cancelled.abort());
      const result = await (input.inspect ? observe(input.url, "report", true, cancelled.signal)
        : input.redirectMode ? observe(input.url, input.redirectMode) : observe(input.url));
      reply(response, !result.ok && (result.code === "busy" || result.code === "rate_limited") ? 429 : 200, result);
    } catch {
      reply(response, 500, { ok: false, code: "unreachable" });
    }
  });
  server.maxConnections = 8;
  server.maxRequestsPerSocket = 1;
  // Reject malformed requests without including parser diagnostics or bytes.
  server.on("clientError", (_error, socket) => socket.destroy());
  return server;
}
