import { createHash, randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { expect, test, vi } from "vitest";
import { connectTimeoutMs, maxRedirects, maxRequestBytes, maxResponseBytes, observePath, readyPath, totalTimeoutMs } from "../fetch-service/contract";
import { createObserver } from "../fetch-service/observe";
import { createFetchServer } from "../fetch-service/service";
import { openPinned, pinnedRequestOptions, type FetchTransport } from "../fetch-service/transport";

const tlsWire = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("node:https", () => tlsWire);

const origin = "https://public.example.com";
const publicV4 = "93.184.216.34";
const publicV6 = "2606:4700::1111";

test("report mode observes the redirect response without opening its destination", async () => {
  const { observe, resolve, open } = setup();
  open.mockResolvedValueOnce(reply(302, { location: ["https://another.example.org/path"] }));
  expect(await observe(origin, "report")).toMatchObject({ ok: true, status: 302, redirects: 0 });
  expect(resolve).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledTimes(1);
});

test("inspection returns a fingerprint for a redirect and keeps the location and cookies private", async () => {
  const { observe, open, resolve } = setup();
  open.mockResolvedValueOnce(reply(302, {
    location: ["/private-path?token=private-value#private-fragment"], "set-cookie": ["secret-cookie"],
  }));
  const expected = createHash("sha256").update(`${origin}/private-path?token=private-value`).digest("hex");
  const result = await observe(origin, "report", true);
  expect(result).toEqual({ ok: true, status: 302, redirects: 0, elapsedMs: expect.any(Number), inspection: { redirectKey: expected } });
  expect(open).toHaveBeenCalledTimes(1);
  expect(resolve).toHaveBeenCalledTimes(1);
});

test("inspection omits fingerprints for blocked or credential-bearing destinations", async () => {
  const { observe, open } = setup();
  for (const target of ["http://127.0.0.1/", "https://user:password@elsewhere.example.org/", "https://x.com/"]) {
    open.mockResolvedValueOnce(reply(302, { location: [target] }));
    expect(await observe(origin, "report", true)).toMatchObject({ ok: true, inspection: { redirectKey: null } });
  }
  expect(open).toHaveBeenCalledTimes(3);
});

test("inspection extracts bounded plain-text head metadata without disclosing page bytes or response headers", async () => {
  const { observe, open } = setup();
  const head = '<!doctype html><head><title>A &amp; B\n  C</title><meta name="description" content="Read https://host.example.org/?token=secret"><script>privateScript()</script></head>';
  open.mockResolvedValueOnce(reply(200, {
    "content-type": ["text/html; charset=utf-8"], "set-cookie": ["secret-cookie"],
  }, [Buffer.from(head + "<body>secret-body</body>")]));
  expect(await observe(origin, "report", true)).toEqual({
    ok: true, redirects: 0, status: 200, elapsedMs: expect.any(Number),
    inspection: { title: "A & B C", description: "Read [URL]", contentType: "text/html" },
  });
  open.mockResolvedValueOnce(reply(200, { "content-type": ["text/html"] },
    [Buffer.from(" ".repeat(65_536) + "<title>Beyond the metadata limit</title>")]));
  expect(await observe(origin, "report", true)).toMatchObject({
    inspection: { title: null, description: null, contentType: "text/html" },
  });
  open.mockResolvedValueOnce(reply(200, { "content-type": ["text/html"] }, [Buffer.alloc(maxResponseBytes + 1)]));
  expect(await observe(origin, "report", true)).toEqual({ ok: false, code: "response_too_large" });
});

function reply(statusCode = 200, headersDistinct: Record<string, string[]> = {}, chunks: Buffer[] = []) {
  return Object.assign(Readable.from(chunks), { statusCode, headersDistinct });
}

function setup() {
  const resolve = vi.fn<FetchTransport["resolve"]>().mockResolvedValue([publicV4]);
  const open = vi.fn<FetchTransport["open"]>().mockImplementation(async () => reply());
  return { observe: createObserver({ resolve, open }), resolve, open };
}

test.each([
  "file:///local", "ftp://public.example.com/", "https://user:pass@public.example.com/",
  "https://public.example.com:8080/", "http://2130706433/", "http://127.1/",
  "http://0x7f000001/", "http://0177.0.0.1/", "https://public.example.com\\local",
])("rejects an invalid authority, scheme, or port before DNS or transport (%s)", async (url) => {
  const { observe, resolve, open } = setup();
  expect(await observe(url)).toEqual({ ok: false, code: "invalid_url" });
  expect(resolve).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
});

test.each([
  "http://127.0.0.1/", "http://10.0.0.4/", "http://100.64.0.5/", "http://192.168.1.1/",
  "http://169.254.169.254/", "http://168.63.129.16/", "http://metadata.google.internal/",
  "http://[::1]/", "http://[fd00::1]/", "http://[fe80::1]/", "http://[::ffff:7f00:1]/",
  "http://[64:ff9b::7f00:1]/", "http://[ff02::1]/", "http://[2001:db8::1]/",
  "http://224.0.0.1/", "http://240.0.0.1/", "https://mobile.twitter.com/", "https://x.com/",
])("denies a private, special-use, or excluded destination before transport (%s)", async (url) => {
  const { observe, resolve, open } = setup();
  expect(await observe(url)).toEqual({ ok: false, code: "forbidden_destination" });
  expect(resolve).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
});

test.each(["10.0.0.8", "fd00::2", "::ffff:5db8:d822", "3fff::1"])(
  "rejects the entire DNS result when any answer is forbidden (%s)",
  async (denied) => {
    const { observe, resolve, open } = setup();
    resolve.mockResolvedValue([publicV4, publicV6, denied]);
    expect(await observe(origin)).toEqual({ ok: false, code: "forbidden_destination" });
    expect(open).not.toHaveBeenCalled();
  },
);

test("pins the first approved answer while preserving the normalized Host, TLS identity and request path", async () => {
  const { observe, resolve, open } = setup();
  resolve.mockResolvedValueOnce([publicV6, publicV4]).mockResolvedValueOnce(["127.0.0.1"]);
  const input = "HTTPS://PUBLIC.EXAMPLE.COM:443/a%20b?edition=1#about";
  expect(await observe(input)).toMatchObject({ ok: true, status: 200, redirects: 0 });
  expect(resolve).toHaveBeenCalledTimes(1);
  const [target, pin, signal] = open.mock.calls[0];
  expect(pin).toEqual({ address: publicV6, family: 6 });
  const options = pinnedRequestOptions(target, pin, signal, "https://netlore.example.com/contact");
  expect(options).toMatchObject({
    hostname: publicV6, family: 6, port: 443, servername: "public.example.com", rejectUnauthorized: true,
    path: "/a%20b?edition=1", agent: false, headers: { Host: "public.example.com" },
  });
  expect(Object.keys(options.headers!).sort()).toEqual(["Accept-Encoding", "Connection", "Host", "User-Agent"]);
});

test("re-resolves a relative redirect and refuses a changed DNS answer", async () => {
  const { observe, resolve, open } = setup();
  resolve.mockResolvedValueOnce([publicV4]).mockResolvedValueOnce(["127.0.0.1"]);
  open.mockResolvedValueOnce(reply(302, { location: ["/next"] }));
  expect(await observe(origin)).toEqual({ ok: false, code: "forbidden_destination" });
  expect(resolve).toHaveBeenCalledTimes(2);
  expect(open).toHaveBeenCalledTimes(1);
});

test("refuses a forbidden redirect and follows at most five valid redirects", async () => {
  const { observe, open } = setup();
  open.mockResolvedValueOnce(reply(301, { location: ["http://169.254.169.254/"] }));
  expect(await observe(origin)).toEqual({ ok: false, code: "forbidden_destination" });
  expect(open).toHaveBeenCalledTimes(1);
  open.mockClear().mockImplementation(async () => reply(307, { location: ["/again"] }));
  expect(await observe(origin)).toEqual({ ok: false, code: "too_many_redirects" });
  expect(open).toHaveBeenCalledTimes(maxRedirects + 1);
});

test("enforces response bounds without relaying any bytes or response headers", async () => {
  const { observe, open } = setup();
  open.mockResolvedValueOnce(reply(200, { "content-length": [String(maxResponseBytes + 1)] }));
  expect(await observe(origin)).toEqual({ ok: false, code: "response_too_large" });
  open.mockResolvedValueOnce(reply(200, {}, [Buffer.alloc(maxResponseBytes), Buffer.from("1")]));
  expect(await observe(origin)).toEqual({ ok: false, code: "response_too_large" });
  open.mockResolvedValueOnce(reply(200, { "content-encoding": ["gzip"] }));
  expect(await observe(origin)).toEqual({ ok: false, code: "unsupported_encoding" });
  open.mockResolvedValueOnce(reply(403, { "set-cookie": ["fixture=secret"] }, [Buffer.from("fixture-secret")]));
  expect(await observe(origin)).toEqual({ ok: true, status: 403, redirects: 0, elapsedMs: expect.any(Number) });
});

test("coarse error codes omit upstream details", async () => {
  const { observe, resolve, open } = setup();
  resolve.mockResolvedValueOnce([]);
  expect(await observe(origin)).toEqual({ ok: false, code: "dns_failed" });
  open.mockRejectedValueOnce(new Error("fixture hostname, IP, URL query and socket error"));
  expect(await observe(origin)).toEqual({ ok: false, code: "unreachable" });
});

test("bounds concurrency and deadlines and releases capacity after a timeout", async () => {
  vi.useFakeTimers();
  try {
    const { observe, resolve } = setup();
    resolve.mockImplementation((_host, signal) => new Promise((_result, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }));
    const active = Array.from({ length: 4 }, () => observe(origin));
    expect(await observe(origin)).toEqual({ ok: false, code: "busy" });
    await vi.advanceTimersByTimeAsync(totalTimeoutMs);
    expect(await Promise.all(active)).toEqual(Array.from({ length: 4 }, () => ({ ok: false, code: "timeout" })));
    resolve.mockResolvedValue([publicV4]);
    expect(await observe(origin)).toMatchObject({ ok: true, status: 200 });
  } finally {
    vi.useRealTimers();
  }
});

test("the same deadline bounds a stalled response body", async () => {
  vi.useFakeTimers();
  try {
    const { observe, open } = setup();
    open.mockImplementation(async (_target, _pin, signal) => {
      const response = Object.assign(new Readable({ read() {} }), { statusCode: 200, headersDistinct: {} });
      signal.addEventListener("abort", () => response.destroy(signal.reason), { once: true });
      return response;
    });
    const pending = observe(origin);
    await vi.advanceTimersByTimeAsync(totalTimeoutMs);
    expect(await pending).toEqual({ ok: false, code: "timeout" });
  } finally {
    vi.useRealTimers();
  }
});

test("the connection timer includes TLS negotiation", async () => {
  vi.useFakeTimers();
  try {
    const client = Object.assign(new EventEmitter(), {
      end: vi.fn(),
      destroy(error: Error) { client.emit("error", error); client.emit("close"); },
    });
    tlsWire.request.mockReturnValueOnce(client);
    const pending = openPinned(new URL(origin), { address: publicV4, family: 4 }, new AbortController().signal, origin);
    const rejected = expect(pending).rejects.toMatchObject({ code: "timeout" });
    const socket = new EventEmitter();
    client.emit("socket", socket);
    socket.emit("connect");
    await vi.advanceTimersByTimeAsync(connectTimeoutMs);
    await rejected;
  } finally {
    vi.useRealTimers();
  }
});

test("limits repeated requests to the same hostname before transport", async () => {
  const { observe, open } = setup();
  for (let index = 0; index < 12; index++) {
    expect(await observe(origin)).toMatchObject({ ok: true });
  }
  expect(await observe(origin)).toEqual({ ok: false, code: "rate_limited" });
  expect(open).toHaveBeenCalledTimes(12);
});

test("the internal socket requires authentication and validates bounded JSON", async () => {
  const token = "a".repeat(64);
  const observe = vi.fn(async () => ({ ok: true, status: 200, redirects: 0, elapsedMs: 0 }) as const);
  const server = createFetchServer(token, observe);
  const id = `netlore-fetch-test-${randomUUID()}`;
  const socketPath = process.platform === "win32" ? `\\\\.\\pipe\\${id}` : join(tmpdir(), `${id}.sock`);
  server.listen(socketPath);
  await once(server, "listening");

  function call(body: string, authorization?: string, path = observePath, method = "POST") {
    return new Promise<{ status: number | undefined; result: unknown; capability?: string }>((resolve, reject) => {
      const client = request({
        socketPath, path, method,
        headers: {
          "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body),
          ...(authorization && { Authorization: authorization }),
        },
      }, async (response) => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of response as AsyncIterable<Buffer>) chunks.push(chunk);
          resolve({
            status: response.statusCode, result: chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null,
            ...(response.headers["x-netlore-inspection"] === "1" && { capability: "1" }),
          });
        } catch (error) { reject(error); }
      });
      client.on("error", reject);
      client.end(body);
    });
  }

  try {
    const body = JSON.stringify({ url: origin });
    expect(await call(body)).toEqual({ status: 401, result: { ok: false, code: "unauthorized" } });
    const auth = `Bearer ${token}`;
    expect(await call("", undefined, readyPath, "GET")).toEqual({ status: 401, result: { ok: false, code: "unauthorized" } });
    expect(await call("", auth, readyPath, "GET")).toEqual({ status: 204, result: null, capability: "1" });
    expect(await call(JSON.stringify({ url: origin, inspect: true }), auth))
      .toEqual({ status: 400, result: { ok: false, code: "invalid_request" } });
    expect(await call(JSON.stringify({ url: origin, headers: { Cookie: "fixture" } }), auth))
      .toEqual({ status: 400, result: { ok: false, code: "invalid_request" } });
    expect(await call(" ".repeat(maxRequestBytes + 1), auth))
      .toEqual({ status: 400, result: { ok: false, code: "invalid_request" } });
    expect(observe).not.toHaveBeenCalled();
    expect(await call(body, auth)).toMatchObject({ status: 200, result: { ok: true, status: 200 } });
    expect(observe).toHaveBeenCalledWith(origin);
    expect(await call(JSON.stringify({ url: origin, redirectMode: "report", inspect: true }), auth)).toMatchObject({ status: 200 });
    expect(observe).toHaveBeenLastCalledWith(origin, "report", true, expect.any(AbortSignal));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
