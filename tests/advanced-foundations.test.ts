import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";
import manifest from "../src/app/manifest";
import { extensionOperation, extensionOrigin, extensionSecret } from "../src/modules/extension/access";
import { searchFilters } from "../src/modules/search/input";
import { primaryNav, mobileNav, accountNav, routeIsWithin, quickSaveHref } from "../src/components/site-nav";

test("install manifest points to correctly sized branded PNGs", () => {
  const value = manifest();
  expect(value).toMatchObject({ display:"standalone",scope:"/",start_url:"/" });
  expect(value.icons?.some(({ purpose }) => purpose==="maskable")).toBe(true);
  for (const icon of value.icons ?? []) {
    const bytes = readFileSync(new URL("../public"+icon.src,import.meta.url));
    expect(bytes.readUInt32BE(16)+"x"+bytes.readUInt32BE(20)).toBe(icon.sizes);
  }
});

test("worker never caches private navigations, fetches or logout and owns only its versioned caches", async () => {
  const events = new Map<string,(v:object) => void>();
  const put = vi.fn(async () => undefined);
  const remove = vi.fn(async () => true);
  const fetchStatic = vi.fn(async (request: { url: string; mode: string }) => {
    if (request.mode==="navigate") throw new Error("offline");
    const headers = new Headers({ "Cache-Control":request.url.includes("private") ? "private, immutable" : "public, immutable" });
    return { ok:true, type:"basic", redirected:false, headers, clone: () => new Response("asset") };
  });
  const response = new Response("Offline shell");
  const caches = { keys: async () => ["netlore-static-1","netlore-static-2","netlore-static-3","unrelated"], delete:remove,
    open:async () => ({ addAll:vi.fn(),match:async (key: unknown) => key==="/pwa/offline.html" ? response : undefined,put }) };
  runInNewContext(readFileSync(new URL("../public/netlore-sw.js",import.meta.url),"utf8"),{
    self:{ location:{ origin:"https://netlore.example" }, addEventListener:(key:string,callback:(v:object)=>void) => events.set(key,callback) },
    caches,URL,Response,fetch:fetchStatic,
  });
  const run = (url:string,mode:string,method="GET",destination="") => {
    const respondWith = vi.fn<(response: Promise<Response>) => void>();
    events.get("fetch")!({ request:{ url:"https://netlore.example"+url,mode,method,destination },respondWith });
    return respondWith;
  };
  for (const path of ["/mutuals","/mutuals/orbit","/account/data","/admin/reports","/api/extension"]) {
    expect(run(path,"cors")).not.toHaveBeenCalled();
  }
  expect(run("/api/auth/sign-out","cors","POST")).not.toHaveBeenCalled();
  const nav = run("/library","navigate");
  expect(await nav.mock.calls[0][0]).toBe(response);
  expect(fetchStatic).toHaveBeenCalledTimes(1);
  expect(put).not.toHaveBeenCalled();
  await run("/_next/static/chunks/private.js","cors","GET","script").mock.calls[0][0];
  expect(put).not.toHaveBeenCalled();
  await run("/_next/static/chunks/contenthash.js","cors","GET","script").mock.calls[0][0];
  expect(put).toHaveBeenCalledTimes(1);
  const waitUntil = vi.fn<(task: Promise<unknown>) => void>();
  events.get("activate")!({ waitUntil });
  await waitUntil.mock.calls[0][0];
  expect(remove.mock.calls).toEqual([["netlore-static-1"],["netlore-static-2"]]);
});

test("public search bounds queries and extension commands exclude staff operations", () => {
  expect(searchFilters.parse({ q:" Café 銀魂 ",page:"2",kind:"creator" })).toMatchObject({ q:"Café 銀魂",page:2 });
  expect(searchFilters.safeParse({ q:"x",page:"21" }).success).toBe(false);
  expect(searchFilters.safeParse({ q:"x",page:"1",kind:"mutuals" }).success).toBe(false);
  expect(extensionOrigin.safeParse("chrome-extension://"+"a".repeat(32)).success).toBe(true);
  expect(extensionOrigin.safeParse("https://example.org").success).toBe(false);
  expect(extensionSecret.safeParse("key").success).toBe(false);
  expect(extensionOperation.safeParse({ operation:"admin" }).success).toBe(false);
});

test("shell metadata keeps correct active families, staff visibility and quick save", () => {
  expect(primaryNav.find((group) => group.href==="/discover")?.families.some((path) => routeIsWithin("/starter-packs/example",path))).toBe(true);
  expect(primaryNav.find((group) => group.href==="/library")?.items.some((item) => item.href==="/mutuals/orbit")).toBe(true);
  expect(mobileNav.find((item) => item.label==="Save")?.href).toBe(quickSaveHref);
  expect(accountNav({ signedIn:true,name:"Member",staff:false }).some((item) => item.href==="/admin")).toBe(false);
});
