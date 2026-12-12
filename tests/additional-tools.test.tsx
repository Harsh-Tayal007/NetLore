import { renderToStaticMarkup } from "react-dom/server";
import { expect,test } from "vitest";
import { browserToolConfig } from "../src/app/(public)/tools/browser-tool-config";
import { browserToolCatalog } from "../src/app/(public)/tools/catalog";
import { ToolsHub } from "../src/app/(public)/tools/tools-hub";
import { topicFor } from "../src/content/docs";
import { archiveLookup,campaignLink,extractLinks,loadParameters,normalizeProfile,replaceParameters } from "../src/modules/tools/local-links";
import { base64Text,compareLines,convertCase,formatJson,urlCodec } from "../src/modules/tools/local-text";
import { convertTime,snowflakeId } from "../src/modules/tools/local-time";

test("query editing round-trips duplicate names and preserves fragments",()=>{
  const url = "https://example.org/page?a=1&a=2&blank#part";
  expect(loadParameters(url)).toBe("a=1\na=2\nblank=");
  expect(replaceParameters(url,"a=one\na=x=y\n=empty")).toBe("https://example.org/page?a=one&a=x%3Dy&=empty#part");
  expect(replaceParameters(url,"")).toBe("https://example.org/page#part");
  expect(replaceParameters(url,"missing-equals")).toBeNull();
  expect(loadParameters("https://example.org/?line=x%0Ay")).toBeNull();
  expect(campaignLink("https://example.org/?x=a%20b&UTM_SOURCE=old&utm_term=prior#here",["notes","email","春","",""]))
    .toBe("https://example.org/?x=a%20b&utm_source=notes&utm_medium=email&utm_campaign=%E6%98%A5#here");
  expect(campaignLink("javascript:alert(1)",["src","email","test","",""])).toBeNull();
});

test("profile and archive links are passive, structured and strip private query values",()=>{
  expect(normalizeProfile("https://www.twitter.com/NetLore?token=secret")).toBe("https://x.com/netlore");
  expect(normalizeProfile("https://www.youtube.com/@音楽")).toBe("https://youtube.com/@%E9%9F%B3%E6%A5%BD");
  for (const bad of ["https://www.instagram.com/reels/","https://github.com/settings","https://x.com/a/status/12","https://x.com/%FE","https://x.com.evil.org/alice"]) expect(normalizeProfile(bad)).toBeNull();
  expect(archiveLookup("https://example.org/archive?a=secret#private")).toBe("https://web.archive.org/web/*/https://example.org/archive");
  expect(archiveLookup("http://localhost:3000/personal")).toBeNull();
  expect(archiveLookup("https://alice:secret@example.org/private")).toBeNull();
});

test("bulk link extraction deduplicates after normalization and exports valid NetLore JSON",()=>{
  const text = 'A (https://example.org/a_(test)). B <https://example.org/a_(test)?utm_source=x> C "https://example.net/"';
  expect(extractLinks(text,true)).toEqual({ urls:["https://example.org/a_(test)","https://example.net/"],duplicates:1,truncated:false });
  expect(extractLinks(text,false).urls).toHaveLength(3);
  expect(extractLinks(Array.from({ length:251 },(_,i)=>`https://example.org/${i}`).join(" "),true)).toMatchObject({ truncated:true });
  const result = browserToolConfig["bulk-link-extractor"].run({ text,mode:"json",tracking:"remove" });
  expect(JSON.parse(result.fileText!).bookmarks.map(({ originalUrl }: { originalUrl:string })=>originalUrl)).toEqual(result.save);
});

test("URL and Base64 codecs preserve Unicode and reject malformed inputs",()=>{
  expect(urlCodec("café &", "encode")).toBe("caf%C3%A9%20%26");
  expect(urlCodec("hi+there%2B", "form")).toBe("hi there+");
  expect(()=>urlCodec("%c3", "decode")).toThrow();
  const text = "\uFEFF銀魂 and é 💫";
  for (const suffix of ["","-url"]) expect(base64Text(base64Text(text,`encode${suffix}`),`decode${suffix}`)).toBe(text);
  expect(()=>base64Text("Zh==","decode")).toThrow();
  expect(()=>base64Text("/w==","decode")).toThrow();
  expect(()=>base64Text("\uD800","encode")).toThrow();
});

test("JSON formatting preserves numeric tokens and reports malformed input",()=>{
  const source = String.raw`{"id":9007199254740993123, "dup":1, "dup":2, "escaped":"x\"y \u00e9", "empty":[]}`;
  expect(formatJson(source,0)).toBe(source.replaceAll(', "',',"'));
  expect(formatJson(source,2)).toContain('  "id": 9007199254740993123,\n  "dup": 1,\n  "dup": 2,');
  expect(()=>formatJson('{"bad":1,}',2)).toThrow(SyntaxError);
  expect(()=>formatJson("[".repeat(51)+"]".repeat(51),2)).toThrow("50 nesting levels");
});

test("Unicode inspection and line comparison preserve combining characters and whitespace",()=>{
  expect(convertCase("aÉ \u0301😀","inspect")).toContain("U+0301");
  expect(convertCase("Cafe\u0301","nfc")).toBe("Café");
  expect(compareLines("a\r\nb\n", "a\n b\n")).toEqual([{ kind:"same",text:"a" },{ kind:"removed",text:"b" },{ kind:"added",text:" b" },{ kind:"same",text:"" }]);
  expect(compareLines("x\n".repeat(301),"")).toBeNull();
});

test("QR output is generated geometry with no embedded external references",()=>{
  const result = browserToolConfig["qr-generator"].run({ url:"https://example.org/銀魂" });
  expect(result.qr?.size).toBeGreaterThan(29);
  expect(result.text).toBe("https://example.org/%E9%8A%80%E9%AD%82");
  expect(result.fileText).toMatch(/^<svg[^>]*>[\s\S]*fill="black"\/><\/svg>$/u);
  expect(result.fileText).not.toContain("example.org");
});

test("post links reuse Snowflake decoding with no host guessing",()=>{
  const id = "1721234567890123456";
  expect(snowflakeId(`https://x.com/i/web/status/${id}?s=20`)).toBe(id);
  expect(convertTime(`https://twitter.com/a/status/${id}`,"snowflake")).toEqual(convertTime(id,"snowflake"));
  expect(convertTime(`https://x.com.example.org/a/status/${id}`,"snowflake")).toBeNull();
  expect(convertTime("9223372036854775808","snowflake")).toBeNull();
});

test("new tools appear in the shared hub and link to handbook topics",()=>{
  const html = renderToStaticMarkup(<ToolsHub enabled={false} />);
  for (const slug of Object.keys(browserToolCatalog) as (keyof typeof browserToolCatalog)[]) {
    expect(html).toContain(`href="/tools/${slug}"`);
    expect(topicFor(`tools.${slug}`)).toBeTruthy();
  }
  expect(html).toContain("Public research");
  expect(html).toContain("Text and data");
});
