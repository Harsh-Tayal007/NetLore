import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ArchiveRecord } from "../src/components/archive-document";
import { ArchiveCitation } from "../src/components/archive-citation";
import { ArchiveEditions } from "../src/components/archive-masthead";
import { ArchiveNav } from "../src/components/archive-nav";
import { ArchiveRatio } from "../src/components/archive-ratio";
import { archiveDocument, archiveProposal } from "../src/modules/archive/input";
import { archiveListHref, readArchiveKind } from "../src/modules/archive/links";
import { archiveDatePrecision, groupRewindPeriods } from "../src/modules/archive/feeds";
import { manualRatioMultiplier } from "../src/modules/archive/ratio";

const draft = {
  title: "A documented event", summary: "Original summary.",
  sources: [{ url: "https://x.com/example/status/1", context: "Editorial description", observed: null, availability: "unknown" }],
  origin: { status: "disputed", justification: "Accounts differ", source: 1 },
  events: [{ date: "2024", precision: "year", detail: "Appeared in the sources", source: 1 },
    { date: null, precision: "unknown", detail: "The next event", source: null }],
};

test("archive sections have one current link and search pagination preserves the original query", () => {
  const html = renderToStaticMarkup(<ArchiveNav current="/culture/rewind" />);
  expect([...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual([
    "/archive", "/culture/ratios", "/culture/hall-of-fame", "/culture/rewind", "/culture/graveyard", "/lost-and-found",
  ]);
  expect(html).toMatch(/aria-current="page"[^>]*href="\/culture\/rewind"/);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(archiveListHref("links & dates", "next-entry")).toBe("/archive?q=links+%26+dates&after=next-entry");
  expect(archiveListHref("")).toBe("/archive");
  expect(archiveListHref("links", "next-entry", "meme")).toBe("/archive?q=links&kind=meme&after=next-entry");
  expect(readArchiveKind(["meme", "trend"])).toBeUndefined();
  const editions = renderToStaticMarkup(<ArchiveEditions />);
  for (const href of ["/archive?kind=trend", "/archive?kind=meme", "/culture/hall-of-fame?limit=20"]) {
    expect(editions).toContain(`href="${href}"`);
  }
});

test("the archive displays evidence and uncertainty without implying a more precise date", () => {
  const html = renderToStaticMarkup(<ArchiveRecord document={archiveDocument.parse(draft)} />);
  expect(html).toContain('dateTime="2024"');
  expect(html).not.toContain("2024-01-01");
  expect(html).toContain("Date unknown");
  expect(html).toContain("Disputed");
  expect(html).toContain('href="#archive-source-1"');
  expect(html).toContain('href="https://x.com/example/status/1"');
  expect(html).toContain("Editorial notes for source 1");
  expect(renderToStaticMarkup(<ArchiveCitation number={2} slug="an-entry" />)).toContain('href="/archive/an-entry#archive-source-2"');
});

test("Rewind keeps date precision when grouping months and year-only records", () => {
  const items = [{ date: "2025-06-03" }, { date: "2025-06" }, { date: "2025-01-01" }, { date: "2025" }, { date: "2024-12" }];
  expect(groupRewindPeriods(items)).toEqual([
    { period: "2025-06", events: items.slice(0, 2) }, { period: "2025-01", events: [items[2]] },
    { period: "2025", events: [items[3]] }, { period: "2024-12", events: [items[4]] },
  ]);
  expect(items.map(({ date }) => archiveDatePrecision(date))).toEqual(["Exact date", "Month only", "Exact date", "Year only", "Month only"]);
});

test("archive validation checks real dates, source references, and URL credentials", () => {
  expect(archiveDocument.safeParse({ ...draft, events: [{ ...draft.events[0], date: "2025-02-29", precision: "day" }] }).success).toBe(false);
  expect(archiveDocument.safeParse({ ...draft, origin: { ...draft.origin, source: 2 } }).success).toBe(false);
  expect(archiveDocument.safeParse({ ...draft, sources: [{ ...draft.sources[0], url: "https://user:pass@x.com/post" }] }).success).toBe(false);
});

const ratio = {
  originalUrl: "https://x.com/example/status/1", responseUrl: "https://x.com/example/status/2",
  relation: "quote", observed: "2024-10-01", source: 1, originalLikes: "0", responseLikes: "9223372036854775807",
} as const;

test("manual ratio math preserves bigint counts and distinguishes unknown and zero", () => {
  expect(manualRatioMultiplier(null, "10")).toBeNull();
  expect(manualRatioMultiplier("0", "10")).toBeNull();
  expect(manualRatioMultiplier("10", null)).toBeNull();
  expect(manualRatioMultiplier("80", "0")).toBe("0×");
  expect(manualRatioMultiplier("80", "120")).toBe("1.5×");
  expect(manualRatioMultiplier("8", "9")).toBe("1.13×");
  expect(manualRatioMultiplier("9223372036854775807", "1")).toBe("<0.01×");
  expect(manualRatioMultiplier("1", "9223372036854775807")).toBe("9,223,372,036,854,775,807×");
});

test("ratio drafts require distinct links, bounded counts, and evidence from the same draft", () => {
  const fields = { slug: "ratio-entry", kind: "ratio", request: "b686b9bf-97dc-4130-8e64-f8a37f67ec02", create: true, base: null };
  expect(archiveProposal.safeParse({ ...fields, document: { ...draft, ratio } }).success).toBe(true);
  expect(archiveProposal.safeParse({ ...fields, kind: "trend", document: { ...draft, ratio } }).success).toBe(false);
  for (const value of [
    { ...ratio, responseUrl: ratio.originalUrl },
    { ...ratio, responseUrl: ratio.originalUrl + "?utm_source=reader#discussion" },
    { ...ratio, observed: "9999-12-31" },
    { ...ratio, responseLikes: "9223372036854775808" },
    { ...ratio, source: 2 },
  ]) {
    expect(archiveDocument.safeParse({ ...draft, ratio: value }).success).toBe(false);
  }
});

test("withheld counts render only observation context and permitted zero has no multiplier", () => {
  const hidden = renderToStaticMarkup(<ArchiveRatio ratio={{ ...ratio, provenance: "manual", countsPublic: false }} />);
  expect(hidden).toContain("Source 1");
  expect(hidden).toContain('href="https://x.com/example/status/1"');
  expect(hidden).not.toContain("9,223,372,036,854,775,807");
  expect(hidden).not.toContain("archive-ratio-track");
  const published = renderToStaticMarkup(<ArchiveRatio ratio={{ ...ratio, provenance: "manual", countsPublic: true }} />);
  expect(published).toContain("9,223,372,036,854,775,807");
  expect(published).toContain("Undefined");
  expect(published).toContain("Absolute like difference");
  expect(published).toContain("inline-size:0%");
  expect(published).toContain("inline-size:100%");
  const incomplete = renderToStaticMarkup(<ArchiveRatio ratio={{ ...ratio, originalLikes: null, provenance: "manual", countsPublic: true }} />);
  expect(incomplete).not.toContain("archive-ratio-track");
  expect(incomplete).toContain("Unknown");
});
