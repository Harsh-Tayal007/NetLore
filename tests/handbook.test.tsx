import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import Documentation, { generateStaticParams } from "../src/app/(public)/docs/[module]/page";
import DocsIndex from "../src/app/(public)/docs/page";
import { activeSection, articleTop, readArticleAnchor } from "../src/app/(public)/docs/article-position";
import { docFor, docOrder, docs, startingTopics, topicFor } from "../src/content/docs";
import { searchDocs } from "../src/content/docs/search";
import { InfoTip } from "../src/components/ui/info-tip";

vi.mock("server-only", () => ({}));

test("the handbook groups each published module exactly once and keeps existing routes", () => {
  expect([...docOrder].sort()).toEqual(docs.map(({ slug }) => slug).sort());
  expect(generateStaticParams()).toEqual(docs.map(({ slug }) => ({ module: slug })));
  const html = renderToStaticMarkup(<DocsIndex />);
  expect(html).toContain("Search documentation");
  for (const key of startingTopics) expect(html).toContain(topicFor(key).href);
});

test("local search matches terms across a section and returns valid existing anchors", () => {
  expect(searchDocs("Engagement impressions")[0]?.href).toBe("/docs/tools#engagement-calculator");
  expect(searchDocs("  CÓLLECTIONS ")).toEqual(expect.arrayContaining([expect.objectContaining({ href: "/docs/library#collections-tags" })]));
  expect(searchDocs("eight folder levels").map(({ href }) => href)).toContain("/docs/library#import-export");
  expect(searchDocs("%%%")).toEqual([]);
  expect(searchDocs("definitely-not-a-netlore-term")).toEqual([]);
  for (const { href } of searchDocs("private")) {
    const [, slug, anchor] = href.match(/^\/docs\/([^#]+)#(.+)$/) ?? [];
    expect(docFor(slug)?.sections.some(({ id }) => id === anchor)).toBe(true);
  }
});

test("article contents and copy actions use canonical section IDs", async () => {
  const html = renderToStaticMarkup(await Documentation({ params: Promise.resolve({ module: "library" }) }));
  for (const { id, title } of docFor("library")?.sections ?? []) {
    expect(html).toContain(`href="#${id}"`);
    expect(html.match(new RegExp(` id="${id}"`, "g"))).toHaveLength(1);
    expect(html).toContain(`Copy link to ${title}`);
  }
  expect(html).toContain('aria-current="location"');
  expect(html).toContain("Step-by-step guide");
  expect(html).toContain("Workflow");
  expect(html).toContain("Back to top");
});

test("tool help exposes structured details from the same documentation section", () => {
  const html = renderToStaticMarkup(<InfoTip topic="tools.ratio-calculator" />);
  expect(html).toContain('aria-haspopup="dialog"');
  expect(html).toContain('role="dialog"');
  expect(html).toContain("Compared count − reference count");
  expect(html).toContain("Comparing 120 with a reference of 80");
  expect(html).toContain('href="/docs/tools#ratio-calculator"');
});

test("position tracking accepts only known anchors and resolves section gaps and document end", () => {
  const ids = ["overview", "saving", "privacy"];
  expect(readArticleAnchor("#%73aving", ids)).toBe("saving");
  expect(readArticleAnchor(`#${articleTop}`, ids)).toBe(articleTop);
  for (const hash of ["#unknown", "#%ZZ", "xsaving", ""]) expect(readArticleAnchor(hash, ids)).toBeNull();
  const positions = [{ id: "overview", top: -50 }, { id: "saving", top: 66 }, { id: "privacy", top: 340 }];
  expect(activeSection(positions, 64, false)).toBe("overview");
  expect(activeSection(positions, 66, false)).toBe("saving");
  expect(activeSection(positions, 66, true)).toBe("privacy");
});
