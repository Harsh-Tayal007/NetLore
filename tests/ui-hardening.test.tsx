import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import Link from "next/link";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import LoadingLibrary from "../src/app/(account)/library/loading";
import { PublicSearchForm } from "../src/app/(public)/public-search-form";
import PageError from "../src/app/error";
import NotFound from "../src/app/not-found";
import { CollectionPreview } from "../src/components/ui/collection-preview";
import { EvidenceHost } from "../src/components/ui/evidence-host";
import { InfoTip } from "../src/components/ui/info-tip";
import { isSearchShortcut } from "../src/components/search-shortcut";

function* presentationFiles(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* presentationFiles(path);
    else if (/\.(?:tsx|css)$/.test(entry.name) && !["tokens.css", "react-bits-stepper.tsx"].includes(entry.name)) yield path;
  }
}

test("application-owned presentation colors use shared tokens outside the supplied Stepper palette", () => {
  const source = fileURLToPath(new URL("../src/", import.meta.url));
  const directPaint = /(?<![\w-])#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{4}|[a-f\d]{3})(?![\w-])|\b(?:rgba?|hsla?)\(\s*\d/i;
  const matches: string[] = [];
  for (const directory of ["app", "components", "styles"]) {
    for (const path of presentationFiles(join(source, directory))) {
      const lines = readFileSync(path, "utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        if (directPaint.test(line)) matches.push(`${relative(source, path)}:${index + 1}`);
      });
    }
  }
  expect(matches).toEqual([]);
});

test("loading, not-found, and error states have text and a useful recovery path", () => {
  const loading = renderToStaticMarkup(<LoadingLibrary />);
  expect(loading).toMatch(/role="status"[^>]*>Loading bookmarks/);
  expect(loading).toMatch(/<ul aria-hidden="true"/);
  const missing = renderToStaticMarkup(<NotFound />);
  expect(missing).toContain("Page not found");
  expect(missing).toMatch(/<a[^>]+href="\/"[^>]*>Go home<\/a>/);
  const error = renderToStaticMarkup(<PageError retry={() => undefined} />);
  expect(error).toContain("Page unavailable");
  expect(error).toMatch(/<button[^>]+type="button"[^>]*>Try again<\/button>/);
});

test("an info tip has a named trigger, a matched popover, and a docs link", () => {
  const markup = renderToStaticMarkup(<InfoTip topic="library.search" />);
  const target = markup.match(/popoverTarget="([^"]+)"/i)?.[1];
  expect(markup).toContain('aria-label="About Searching the library"');
  expect(target).toBeTruthy();
  expect(markup).toContain(`id="${target}" popover="auto"`);
  expect(markup).toContain('href="/docs/library#search"');
});

test("a shortened host retains its complete accessible label", () => {
  const host = "an-unusually-long-subdomain.example.com";
  const markup = renderToStaticMarkup(<EvidenceHost host={host} />);
  expect(markup).toContain(`>${host}</span>`);
  expect(markup).toMatch(/aria-hidden="true"[^>]*>[^<]+…[^<]+<\/span>/);
});

test("an invalid directory search references its visible error", () => {
  const markup = renderToStaticMarkup(<PublicSearchForm invalidQuery />);
  const labelId = markup.match(/<label for="([^"]+)"/)?.[1];
  const input = markup.match(/<input\b[^>]*>/)?.[0];
  const errorId = input?.match(/aria-describedby="([^"]+)"/)?.[1];
  expect(labelId).toBeTruthy();
  expect(errorId).toBeTruthy();
  expect(input).toContain(`id="${labelId}"`);
  expect(markup).toContain('aria-invalid="true"');
  expect(markup).toContain(`id="${errorId}"`);
  expect(markup).toContain("Enter up to 120 characters.");
});

test("collection previews keep the primary link and render up to three preview links", () => {
  const folder = <Link href="/library/collections/folder" prefetch={false}>Research</Link>;
  const items = ["Tools", "Articles", "References", "Overflow"].map((label) => ({
    label, href: `/library/collections/${label.toLowerCase()}`,
  }));
  const html = renderToStaticMarkup(<CollectionPreview label="Research" items={items}>{folder}</CollectionPreview>);
  expect(html).toContain('href="/library/collections/folder">Research</a>');
  expect(html).toContain('aria-label="Preview of Research"');
  expect(html.match(/<li>/g)).toHaveLength(3);
  expect(html).toContain('href="/library/collections/tools"');
  expect(html).not.toContain("Overflow");
  expect(html).not.toMatch(/<(details|button)\b/);
  const empty = renderToStaticMarkup(<CollectionPreview label="Research" items={[]}>{folder}</CollectionPreview>);
  expect(empty).toContain('href="/library/collections/folder">Research</a>');
  expect(empty).not.toContain("collection-preview-list");
});

test("search uses a modifier and respects editable fields and open overlays", () => {
  class EditableField {
    isContentEditable = false;
    closest() { return this; }
  }
  const querySelector = vi.fn().mockReturnValue(null);
  vi.stubGlobal("HTMLElement", EditableField);
  vi.stubGlobal("document", { querySelector });
  const keydown = (overrides: Partial<KeyboardEvent> = {}) =>
    Object.assign(new Event("keydown"), { key: "/", code: "Slash", altKey: true }, overrides) as KeyboardEvent;
  try {
    expect(isSearchShortcut(keydown())).toBe(true);
    expect(isSearchShortcut(keydown({ key: "÷" }))).toBe(true);
    expect(isSearchShortcut(keydown({ altKey: false }))).toBe(false);
    expect(isSearchShortcut(keydown({ repeat: true }))).toBe(false);
    const editing = keydown();
    Object.defineProperty(editing, "target", { value: new EditableField() });
    expect(isSearchShortcut(editing)).toBe(false);
    querySelector.mockReturnValue({});
    expect(isSearchShortcut(keydown())).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
