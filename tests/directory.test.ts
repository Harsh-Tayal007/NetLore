import { expect, test, vi } from "vitest";
import { directoryUrl, readDirectoryFilters } from "../src/modules/directory/input";
import { parseDirectorySeed } from "../src/modules/directory/seed-input";

const today = "2026-12-02";
const manifest = {
  schemaVersion: 1,
  categories: [
    { slug: "child", parent: "parent", name: "Child" },
    { slug: "parent", parent: null as string | null, name: "Parent" },
  ],
  resources: [{
    slug: "resource", title: "Public reference", description: "An example description.", canonicalUrl: "https://www.iana.org/domains/",
    categories: ["child"], alternatives: [] as { slug: string; reason: string }[],
    claims: [{ type: "Reference", value: "An editorial claim.", evidenceUrl: "https://www.iana.org/domains/", observedAt: today, status: "documented" }],
  }],
};

test("directory URLs are normalized without network calls and reject unsafe or local destinations", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    expect(directoryUrl("HTTPS://WWW.IANA.ORG.:443/domains/?utm_source=email")).toEqual({ href: "https://www.iana.org/domains/", host: "www.iana.org" });
    for (const url of ["javascript:alert(1)", "//www.iana.org/", "http://localhost/", "http://0177.0.0.1/", "http://[::ffff:7f00:1]/",
      "http://site.internal/", "http://sub.home.arpa/", "https://user:password@www.iana.org/", "https://www.iana.org:8080/"]) {
      expect(directoryUrl(url)).toBeNull();
    }
    expect(fetch).not.toHaveBeenCalled();
  } finally { fetch.mockRestore(); }
});

test("seed validation orders parents first and rejects invalid relations and evidence dates", () => {
  const parse = (value: unknown) => parseDirectorySeed(JSON.stringify(value), today);
  expect(parse(manifest).categories.map(({ slug }) => slug)).toEqual(["parent", "child"]);
  const cycle = structuredClone(manifest);
  cycle.categories[1].parent = "child";
  expect(() => parse(cycle)).toThrow("no cycles");
  const invalid = structuredClone(manifest);
  invalid.resources[0].alternatives = [{ slug: "resource", reason: "Self link" }];
  expect(() => parse(invalid)).toThrow("distinct resources");
  invalid.resources[0].alternatives = [];
  invalid.resources[0].claims[0].observedAt = "2026-12-03";
  expect(() => parse(invalid)).toThrow("cannot be in the future");
  expect(() => parse({ ...manifest, unknown: true })).toThrow("Invalid directory seed field");
});

test("public query and cursor validation bounds user-controlled inputs", () => {
  expect(readDirectoryFilters({ q: "  HTML  ", after: "mdn-web-docs" })).toEqual({ query: "HTML", after: "mdn-web-docs", invalidQuery: false });
  for (const q of [["first", "second"], "x".repeat(121), "secret\0value"]) {
    expect(readDirectoryFilters({ q, after: "../../secret" })).toEqual({ query: "", after: undefined, invalidQuery: true });
  }
});
