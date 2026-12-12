import { expect,test,vi } from "vitest";
import sharp from "sharp";
import { GET } from "../src/app/api/share/card/[kind]/[key]/route";
import { cardLines,renderShareCard,shareCardSvg } from "../src/modules/sharing/card";
import { selectedShareKeys } from "../src/modules/sharing/collections";
import { sharedRecordMetadata } from "../src/modules/sharing/metadata";
import { cardOptions,shareCardPath,shareKey,shareLayouts,shareRecordPath,socialShareLinks } from "../src/modules/sharing/model";

const runtime = vi.hoisted(() => ({ query:vi.fn() }));
vi.mock("server-only",()=>({}));
vi.mock("../src/modules/platform/auth/runtime",() => ({ getAuthRuntime:()=>({ pool:runtime }) }));

const record = { kind:"fandom" as const,key:"example",title:"銀魂 & café <image href='https://private.example/'/>",
  description:"An editorial introduction to published fandom material.",category:"Anime & Manga" };

test("share routes accept only canonical public record identifiers and bounded card options", () => {
  expect(shareKey("mutual","example")).toBeNull();
  expect(shareKey("resource","../library")).toBeNull();
  expect(shareKey("lost","not-a-uuid")).toBeNull();
  expect(cardOptions(new URLSearchParams("layout=huge&theme=dark"))).toBeNull();
  expect(shareRecordPath(record)).toBe("/fandoms/example");
  expect(shareCardPath(record,"square","light",true)).toBe("/api/share/card/fandom/example?layout=square&theme=light&download=1");
  expect(selectedShareKeys(["resource:mdn-web-docs","creator:someone"])).toEqual(["resource:mdn-web-docs","creator:someone"]);
  expect(selectedShareKeys(["resource:mdn-web-docs","resource:mdn-web-docs"])).toBeNull();
  expect(selectedShareKeys(["bookmark:private"])).toBeNull();
  const links = socialShareLinks("A & B","https://netlore.example/fandoms/example");
  expect(new URL(links[0].href).searchParams.get("text")).toBe("A & B\nhttps://netlore.example/fandoms/example");
});

test("Open Graph uses the canonical public URL and the same local landscape PNG", () => {
  vi.stubEnv("APP_ORIGIN","https://netlore.example");
  try {
    const metadata = sharedRecordMetadata(record,record.title,record.description,true);
    expect(metadata.alternates?.canonical).toEqual(new URL("https://netlore.example/fandoms/example"));
    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url:new URL("https://netlore.example/api/share/card/fandom/example?layout=landscape&theme=dark"),width:1200,height:630,type:"image/png" })]);
    expect(metadata.robots).toEqual({ index:false,follow:true });
  } finally { vi.unstubAllEnvs(); }
});

test("PNG cards render at all sizes in both themes with only local authored SVG geometry", async () => {
  const svg = shareCardSvg({ ...record,title:"<image href='x'/>" },"square","dark");
  expect(svg).toContain("&lt;image");
  expect(svg).toContain("&apos;x&apos;/&gt;");
  expect(svg).not.toMatch(/<image|<foreignObject|<script/);
  expect(cardLines("a\u0301a\u0301a\u0301",2,3)).toEqual(["a\u0301a\u0301","a\u0301"]);
  for (const layout of ["compact","square","landscape"] as const) {
    for (const theme of ["dark","light"] as const) {
      const { width,height,format } = await sharp(await renderShareCard(record,layout,theme)).metadata();
      expect({ width,height,format }).toEqual({ ...shareLayouts[layout],format:"png" });
    }
  }
},25000);

test("card responses recheck publication, reject private routes and disable caching", async () => {
  function request(kind: string,key: string,query = "") {
    return GET(new Request(`https://netlore.example/api/share/card/${kind}/${key}${query}`),{ params:Promise.resolve({ kind,key }) });
  }
  runtime.query.mockReset();
  expect((await request("library","private")).status).toBe(404);
  expect((await request("fandom","example","?theme=invalid")).status).toBe(400);
  expect(runtime.query).not.toHaveBeenCalled();
  runtime.query.mockResolvedValueOnce({ rows:[record] }).mockResolvedValueOnce({ rows:[] });
  const response = await request("fandom","example","?download=1");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-disposition")).toContain("netlore-fandom-example-landscape.png");
  expect(response.headers.get("content-type")).toBe("image/png");
  expect((await request("fandom","example")).status).toBe(404);
  expect(runtime.query).toHaveBeenCalledTimes(2);
});
