import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { CategoryLink, DirectoryList } from "../src/app/(public)/directory-list";
import { EntryCard } from "../src/app/(public)/resource-card";
import { categoryIdentity } from "../src/components/category-identity";
import { hueFor, monogram } from "../src/components/ui/monogram";

const resource = { id: "a", title: "AniList", slug: "anilist", description: "A title catalogue.",
  host: "catalog.example", canonicalUrl: "https://catalog.example/", score: 0, availability: "unknown" as const };

test.each([
  ["AniList", "AN"], ["Anime-Planet", "AP"], ["Nu HTML Checker", "NH"], ["銀魂", "銀魂"],
  ["A\u0301", "Á"], ["𐐨", "𐐀"], ["!", "?"],
])("derives a readable title monogram for %s", (title, expected) => {
  expect(monogram(title)).toBe(expected);
  expect(hueFor(title)).toBe(hueFor(title));
});

test("uses purpose-built category icons and preserves the full category name", () => {
  const slugs = ["anime-manga", "art-animation", "blogs", "communities", "databases", "design", "web-development"];
  expect(new Set(slugs.map((slug) => categoryIdentity(slug).icon)).size).toBe(slugs.length);
  expect(renderToStaticMarkup(<CategoryLink href="/categories/art-animation" slug="art-animation" name="Art & Animation" />))
    .toContain('title="Art &amp; Animation"');
});

test("EntryCard omits unknown availability while keeping controls and known statuses", () => {
  const html = renderToStaticMarkup(<EntryCard resource={resource} showCommunity />);
  expect(html).toContain('aria-hidden="true">AN</span>');
  expect(html).not.toContain("Unknown");
  expect(html).toContain('href="/resources/anilist#resource-vote"');
  expect(html).toContain('href="/library?save=1&amp;resource=anilist"');
  const compact = renderToStaticMarkup(<EntryCard compact resource={{ ...resource, availability: "gone" }} />);
  expect(compact).toContain("Not found");
  expect(compact).not.toContain(resource.description);
});

test("sort, search and view controls preserve URL-backed preferences and appropriate cursor behavior", () => {
  const html = renderToStaticMarkup(<DirectoryList page={{ items: [resource], categories: [], nextCursor: "next-cursor" }}
    title="Discover" path="/discover" view="compact" filters={{ query: "MDN", sort: "recent", after: "existing-cursor", invalidQuery: false }} />);
  expect(html).toContain('action="/discover"');
  expect(html).toContain('name="q"');
  expect(html).toMatch(/<select[^>]*name="sort"/);
  expect(html).toContain('name="view" value="compact"');
  expect(html).toContain("?q=MDN&amp;sort=recent&amp;view=grid&amp;after=existing-cursor");
  expect(html).toContain("?q=MDN&amp;sort=recent&amp;view=compact&amp;after=next-cursor");
});

test.each(["light", "dark", "adaptive"])("preserves the outlined %s wordmark geometry in public assets", (theme) => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const file = `wordmark-${theme}.svg`;
  const source = read(`../branding/NetLore_Branding_Assets/originals/${file}`);
  const output = read(`../public/branding/${file}`);
  const paths = (svg: string) => Array.from(svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g), (match) => match[1]);
  expect(paths(output)).toEqual(paths(source));
  expect(output).toContain("#FFC857");
  expect(output).not.toMatch(/<metadata|c2pa|<script|<foreignObject/i);
});
