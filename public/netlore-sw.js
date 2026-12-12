/* global self, caches, URL, fetch, Request, Response */
const prefix = "netlore-static-";
const version = prefix + "3";
const fallback = "/pwa/offline.html";
const offlineAssets = [fallback, "/pwa/icon-192.png"];

self.addEventListener("install", (event) => {
  const assets = offlineAssets.map((path) => new Request(new URL(path, self.location.origin), {
    credentials: "omit", redirect: "error", cache: "reload",
  }));
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(assets)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((key) => key.startsWith(prefix) && key!==version).map((key) => caches.delete(key)))));
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method!=="GET" || url.origin!==self.location.origin) return;
  if (request.mode==="navigate") {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(async () => (await (await caches.open(version)).match(fallback))
      ?? new Response("NetLore is offline.",{ status:503,headers:{ "Content-Type":"text/plain; charset=utf-8" } })));
    return;
  }
  if (url.search || (!(offlineAssets.includes(url.pathname)) &&
    !(/^\/_next\/static\/(?:chunks|css|media)\/[A-Za-z0-9_./-]+\.(?:js|css|woff2)$/.test(url.pathname) &&
      ["script","style","font"].includes(request.destination)))) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    const cached = await cache.match(request);
    if (cached) return cached;
    const result = await fetch(request,{ credentials:"omit",redirect:"error" });
    const policy = result.headers.get("cache-control") ?? "";
    if (result.ok && result.type==="basic" && !result.redirected
        && /(?:^|,)\s*immutable(?:\s*,|$)/i.test(policy) && !/\b(?:private|no-store)\b/i.test(policy)) {
      await cache.put(request,result.clone()).catch(() => undefined);
    }
    return result;
  })());
});
