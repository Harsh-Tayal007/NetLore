import { Resolver } from "node:dns/promises";
import { request as httpRequest, type ClientRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import type { Readable } from "node:stream";
import { connectTimeoutMs, FetchFailure } from "./contract";
import type { PinnedAddress } from "./policy";

export type UpstreamResponse = Readable & Pick<IncomingMessage, "headersDistinct" | "statusCode">;
export type FetchTransport = {
  resolve(hostname: string, signal: AbortSignal): Promise<string[]>;
  open(target: URL, pin: PinnedAddress, signal: AbortSignal): Promise<UpstreamResponse>;
};

export function createResolver(nameserver: string): FetchTransport["resolve"] {
  return async (hostname, signal) => {
    signal.throwIfAborted();
    const resolver = new Resolver({ timeout: 2_000, tries: 1 });
    resolver.setServers([nameserver]);
    const cancel = () => resolver.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const results = await Promise.allSettled([resolver.resolve4(`${hostname}.`), resolver.resolve6(`${hostname}.`)]);
      signal.throwIfAborted();
      return results.flatMap((result) => {
        if (result.status === "fulfilled") return result.value;
        if ((result.reason as NodeJS.ErrnoException).code === "ENODATA") return [];
        throw new FetchFailure("dns_failed");
      });
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  };
}

export function pinnedRequestOptions(target: URL, pin: PinnedAddress, signal: AbortSignal, contact: string): RequestOptions {
  const tls = target.protocol === "https:";
  const hostname = target.hostname;
  const isLiteral = hostname.startsWith("[") || hostname === pin.address;
  return {
    protocol: target.protocol,
    hostname: pin.address,
    family: pin.family,
    port: tls ? 443 : 80,
    servername: tls && !isLiteral ? hostname : undefined,
    rejectUnauthorized: true,
    method: "GET",
    path: target.pathname + target.search,
    headers: {
      Host: target.host,
      "User-Agent": `NetLore-ResourceObserver/1.0 (+${contact})`,
      "Accept-Encoding": "identity",
      Connection: "close",
    },
    maxHeaderSize: 8 * 1024,
    agent: false,
    signal,
  };
}

export function openPinned(target: URL, pin: PinnedAddress, signal: AbortSignal, contact: string): Promise<UpstreamResponse> {
  return new Promise((resolve, reject) => {
    const tls = target.protocol === "https:";
    const request: ClientRequest = (tls ? httpsRequest : httpRequest)(pinnedRequestOptions(target, pin, signal, contact), resolve);
    const connectTimer = setTimeout(() => request.destroy(new FetchFailure("timeout")), connectTimeoutMs);
    request.on("socket", (socket) => {
      socket.once(tls ? "secureConnect" : "connect", () => clearTimeout(connectTimer));
    });
    request.on("close", () => clearTimeout(connectTimer));
    request.on("error", reject);
    request.on("upgrade", (_response, socket) => {
      socket.destroy();
      reject(new FetchFailure("invalid_response"));
    });
    request.end();
  });
}
