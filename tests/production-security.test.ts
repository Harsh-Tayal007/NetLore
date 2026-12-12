import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_SERVER } from "next/constants";
import { expect, test, vi } from "vitest";
import config from "../next.config";

test("common response headers protect public and sensitive routes, with HSTS only in production", async () => {
  const development = await config(PHASE_DEVELOPMENT_SERVER).headers?.();
  const production = await config(PHASE_PRODUCTION_SERVER).headers?.();
  expect(development?.[0].headers.map(({ key }) => key)).not.toContain("Strict-Transport-Security");
  expect(production?.[0]).toMatchObject({
    source: "/:path*",
    headers: expect.arrayContaining([
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Content-Security-Policy", value: expect.stringContaining("frame-ancestors 'none'") },
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
    ]),
  });
  expect(production?.find(({ source }) => source.includes("shared"))?.headers).toContainEqual({
    key: "Cache-Control", value: "private, no-store",
  });
});

test("the service worker never caches private responses and falls back to the generic page", async () => {
  const origin = "https://netlore.example";
  type WorkerEvent = { request?: object; respondWith?: (result: Promise<Response>) => void; waitUntil?: (result: Promise<unknown>) => void };
  const events = new Map<string, (event: WorkerEvent) => void>();
  const cache = { match: vi.fn(async () => new Response("Offline")), put: vi.fn(), addAll: vi.fn() };
  const fetch = vi.fn().mockRejectedValue(new Error("Offline"));
  const open = vi.fn(async () => cache);
  const remove = vi.fn();
  runInNewContext(readFileSync(new URL("../public/netlore-sw.js", import.meta.url), "utf8"), {
    self: { location: { origin }, addEventListener: (name: string, listener: (event: WorkerEvent) => void) => events.set(name, listener) },
    URL, Request, Response, fetch, caches: { open, keys: async () => ["netlore-static-1", "another-app"], delete: remove },
  });
  const waitUntil = vi.fn<(result: Promise<unknown>) => void>();
  events.get("install")?.({ waitUntil });
  await waitUntil.mock.calls[0][0];
  expect(cache.addAll).toHaveBeenCalledWith(expect.arrayContaining([
    expect.objectContaining({ url: origin + "/pwa/offline.html", credentials: "omit", redirect: "error" }),
  ]));
  events.get("activate")?.({ waitUntil });
  await waitUntil.mock.calls[1][0];
  expect(remove.mock.calls).toEqual([["netlore-static-1"]]);

  const respondWith = vi.fn<(result: Promise<Response>) => void>();
  for (const path of ["/api/auth/session", "/library", "/mutuals", "/admin", "/account/data"]) {
    events.get("fetch")?.({ request: { method: "GET", url: origin + path, mode: "cors", destination: "" }, respondWith });
  }
  expect(respondWith).not.toHaveBeenCalled();
  const request = { method: "GET", url: origin + "/library", mode: "navigate" };
  events.get("fetch")?.({ request, respondWith });
  expect(fetch).toHaveBeenCalledWith(request, { cache: "no-store" });
  expect(await (await respondWith.mock.calls[0][0]).text()).toBe("Offline");
  expect(cache.match).toHaveBeenCalledWith("/pwa/offline.html");
  expect(cache.put).not.toHaveBeenCalled();
});
