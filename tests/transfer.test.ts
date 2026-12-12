import { afterEach, expect, test, vi } from "vitest";
import { blankBookmark, decodeTransfer, emptyBundle, MAX_FILE_BYTES, type TransferBundle } from "../src/modules/library/transfer-data";
import { duplicateGroups, parseTransfer, serializeTransfer } from "../src/modules/library/transfer-formats";
import { convertTime } from "../src/modules/tools/local-time";
import { normalizePrivateUrl } from "../src/shared/private-url";

afterEach(() => vi.unstubAllGlobals());

test("NetLore JSON round-trips 5,000 rows exactly and rejects an extra row", () => {
  const bundle: TransferBundle = {
    schemaVersion: 1,
    collections: [{ id: "reading", title: "Reading", parentId: null, position: 5, createdAt: "2024-01-02T00:00:00.123Z" }],
    tags: [{ id: "tag", name: "Articles" }],
    bookmarks: Array.from({ length: 5000 }, (_, index) => ({
      ...blankBookmark(`https://example.test/${index}?utm_source=sample`), title: `Reading ${index} 👋`,
      note: "Line 1\nLine 2", savedAt: "2024-01-02T00:00:00.001Z", updatedAt: "2024-01-02T00:00:01.987Z",
      memberships: [{ collectionId: "reading", position: index }], tagIds: ["tag"],
    })),
  };
  expect(parseTransfer(serializeTransfer(bundle, "json"), "json")).toMatchObject({ bundle, rows: 5000, errors: 0 });
  bundle.bookmarks.push(blankBookmark("https://example.test/extra"));
  expect(parseTransfer(serializeTransfer(bundle, "json"), "json").bundle).toBeNull();
});

test("invalid UTF-8, file size, malformed fields, orphan refs, and folder cycles are rejected", () => {
  expect(decodeTransfer(Uint8Array.of(0xc0, 0xaf))).toBeNull();
  expect(decodeTransfer(new ArrayBuffer(MAX_FILE_BYTES + 1))).toBeNull();
  expect(parseTransfer('{"schemaVersion":2}', "json").bundle).toBeNull();
  expect(parseTransfer('URL,Title\n"https://example.test/,title\n', "csv").bundle).toBeNull();
  expect(parseTransfer('url,title\njavascript:alert(1),Title\n', "csv").bundle).toBeNull();
  const bundle = emptyBundle();
  bundle.bookmarks.push({ ...blankBookmark("https://example.test"), tagIds: ["missing"] });
  bundle.collections.push({ id: "cycle", parentId: "cycle", title: "Cycle", position: 0, createdAt: null });
  expect(parseTransfer(serializeTransfer(bundle, "json"), "json")).toMatchObject({ bundle: null, rows: 1, errors: 2 });
  bundle.bookmarks[0].tagIds = [];
  bundle.collections = Array.from({ length: 9 }, (_, index) => ({
    id: `c${index}`, parentId: index === 0 ? null : `c${index - 1}`, title: `Level ${index}`, position: 0, createdAt: null,
  }));
  expect(parseTransfer(serializeTransfer(bundle, "json"), "json").bundle).toBeNull();
});

test("CSV export guards formula cells and preserves other quoted fields", () => {
  const bundle = emptyBundle();
  bundle.bookmarks.push({ ...blankBookmark("https://example.test"), title: "\t＝1+1", note: 'quoted, "text"\nline two' });
  const csv = serializeTransfer(bundle, "csv");
  expect(csv).toContain(`"'\t＝1+1"`);
  expect(csv).toContain('"quoted, ""text""\nline two"');
  expect(parseTransfer(csv, "csv").bundle?.bookmarks[0]).toMatchObject({ title: "'\t＝1+1", note: 'quoted, "text"\nline two' });
});

test("Netscape HTML is inert, keeps folder paths, and escapes exported content", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const source = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
  <DL><p><DT><H3>Parent &amp; folder</H3><DL><p><DT><H3>Child</H3><DL><p>
  <DT><A HREF="http://127.0.0.1:3/?a=1&amp;b=2" ADD_DATE="1" TAGS="One,Two">&lt;tag&gt;<img src="https://never.example/pixel"></A><DD>Test note
  <script>fetch('https://never.example/script')</script></DL><p></DL><p></DL><p>`;
  const { bundle, issues } = parseTransfer(source, "html");
  expect(issues).toEqual([]);
  expect(bundle?.collections).toMatchObject([{ id: "folder-1", title: "Parent & folder" }, { parentId: "folder-1", title: "Child" }]);
  expect(bundle?.bookmarks).toMatchObject([{ originalUrl: "http://127.0.0.1:3/?a=1&b=2", title: "<tag>", note: "Test note", savedAt: "1970-01-01T00:00:01.000Z", memberships: [{ collectionId: "folder-2" }] }]);
  const exported = serializeTransfer(bundle!, "html");
  expect(exported).not.toMatch(/<script|<img/);
  expect(exported).toContain("&lt;tag&gt;");
  expect(parseTransfer(exported, "html").bundle).toEqual(bundle);
  expect(fetch).not.toHaveBeenCalled();
});

test("tools group only exact normalized URLs, protect signatures, and decode timestamps locally", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const url = "https://Example.test/?utm_source=mail&issue=2#chapter";
  const cleaned = "https://example.test/?issue=2#chapter";
  expect(normalizePrivateUrl(url)?.normalizedUrl).toBe(cleaned);
  expect(normalizePrivateUrl(url, false)?.normalizedUrl).toBe("https://example.test/?utm_source=mail&issue=2#chapter");
  expect(normalizePrivateUrl(`${url.split("#")[0]}&Signature=test`)?.normalizedUrl).toContain("utm_source=mail");
  const { bundle } = parseTransfer(`url\n${url}\n${cleaned}\nhttps://example.test/?issue=2#different\n`, "csv");
  expect(duplicateGroups(bundle!)).toEqual([{ url: cleaned, count: 2 }]);
  expect(convertTime("0", "seconds")?.toISOString()).toBe("1970-01-01T00:00:00.000Z");
  expect(convertTime("4194304", "snowflake")?.getTime()).toBe(1288834974658);
  expect(convertTime("9223372036854775807", "snowflake")).toBeInstanceOf(Date);
  expect(convertTime("9223372036854775808", "snowflake")).toBeNull();
  expect(convertTime("0", "snowflake")).toBeNull();
  expect(convertTime("2024-02-29T05:30:00+05:30", "iso")?.toISOString()).toBe("2024-02-29T00:00:00.000Z");
  expect(convertTime("2025-02-29T00:00Z", "iso")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
