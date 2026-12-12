import { expect, test } from "vitest";
import { decodeBulkRevisions, decodeCursor, encodeCursor, parseTags } from "../src/modules/library/input";
import { normalizePrivateUrl } from "../src/shared/private-url";

test("normalizes authority and known tracking while preserving the original and ordered query bytes", () => {
  const original = "HTTPS://ExAmPle.COM:443/A%2FB?z=a+b&utm_source=feed&a=%20&a=%2b&ref=real#/The/Route";
  expect(normalizePrivateUrl(original)).toEqual({
    originalUrl: original,
    normalizedUrl: "https://example.com/A%2FB?z=a+b&a=%20&a=%2b&ref=real#/The/Route",
    host: "example.com",
  });
  expect(normalizePrivateUrl("http://www.example.com:80?utm_medium=rss#")?.normalizedUrl)
    .toBe("http://www.example.com/#");
  expect(normalizePrivateUrl("https://example.com/a/../B?")?.normalizedUrl).toBe("https://example.com/a/../B?");
  expect(normalizePrivateUrl("https://example.com:8443/Case")?.normalizedUrl).toBe("https://example.com:8443/Case");
});

test("keeps recognized signed query strings intact", () => {
  const original = "https://example.test/a?utm_source=retain&X-Amz-Signature=fixture&order=exact#router";
  expect(normalizePrivateUrl(original)?.normalizedUrl).toBe(original);
});

test("rejects malformed URLs, credentials, control characters and oversized encoded text", () => {
  for (const url of [
    "example.com", "//example.com", "https:example.com", "https:///example.com", "file:///file",
    "javascript:alert(1)", "http://user:pass@example.com", "https://@example.com", "https://bad%40host/",
    "https://example.com:65536", "https://example.com:", "https://example.com:wrong", "https://example.com\\@bad.test",
    "https://example.com/a\nb", "https://example.com/\u0080b", " https://example.com", "https://example.com/a b",
    `https://example.com/${"é".repeat(2050)}`,
  ]) expect(normalizePrivateUrl(url)).toBeNull();
  expect(normalizePrivateUrl(`https://example.com/${"a".repeat(4000)}`)).not.toBeNull();
});

test("cursor round-trips a precise timestamp and id and rejects malformed values", () => {
  const savedAt = "2026-12-01T02:03:04.005Z";
  const id = "92c76715-419b-45a5-93ed-5975104f69c3";
  expect(decodeCursor(encodeCursor(savedAt, id))).toEqual({ savedAt, id });
  expect(decodeCursor(encodeCursor("wrong", id))).toBeNull();
  expect(decodeCursor(encodeCursor(savedAt, "invalid"))).toBeNull();
  expect(decodeCursor("a".repeat(161))).toBeNull();
});

test("tags keep their first spelling and deduplicate by normalized name", () => {
  expect(parseTags(" Research, research , Ａrchive, Archive,, ")).toEqual([
    { name: "Research", normalizedName: "research" },
    { name: "Ａrchive", normalizedName: "archive" },
  ]);
  expect(parseTags("a\nb")).toBeNull();
  expect(parseTags("x".repeat(41))).toBeNull();
  expect(parseTags(Array.from({ length: 21 }, (_, index) => `tag-${index}`).join(","))).toBeNull();
});

test("bulk selection rejects duplicates and selections over 100", () => {
  const updatedAt = "2026-12-01T02:03:04.005Z";
  const row = { id: "92c76715-419b-45a5-93ed-5975104f69c3", updatedAt };
  expect(decodeBulkRevisions(JSON.stringify([row]))).toEqual([row]);
  expect(decodeBulkRevisions(JSON.stringify([row, row]))).toBeNull();
  expect(decodeBulkRevisions(JSON.stringify(Array.from({ length: 101 }, () => ({ ...row, id: crypto.randomUUID() })))))
    .toBeNull();
});
