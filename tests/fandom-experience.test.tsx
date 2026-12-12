import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { FandomCard } from "../src/components/fandom-card";
import { FandomFeedCard } from "../src/components/fandom-feed-card";
import { FandomMasonry } from "../src/components/fandom-masonry";
import { FandomSpoiler } from "../src/components/fandom-spoiler";
import { automaticAppearance, fandomAppearance, resolveFandomAppearance } from "../src/modules/fandoms/appearance";
import { communityName, communityNames, suggestedCommunitySlug } from "../src/modules/community-names";
import { FandomArtwork } from "../src/components/fandom-identity";
import { parseContentManifest } from "../src/modules/fandoms/content-import";
import manifest from "../docs/content/gintama.json";

vi.mock("../src/app/fandom-actions", () => ({ revealFandomSpoiler: vi.fn() }));

test("preset identities are deterministic and reject arbitrary styling", () => {
  expect(resolveFandomAppearance("science-fiction")).toEqual(resolveFandomAppearance("science-fiction"));
  expect(fandomAppearance.safeParse({ ...automaticAppearance, accent: "url(https://example.test)" }).success).toBe(false);
});

test("Appearance Studio values preserve legacy inputs and only render validated artwork", () => {
  expect(fandomAppearance.parse(automaticAppearance)).toEqual(automaticAppearance);
  const appearance = fandomAppearance.parse({ accent: "#7DD3FC", banner: "japanese-waves", icon: "text:銀", pattern: "waves" });
  const markup = renderToStaticMarkup(<FandomArtwork seed="gintama" category="anime-manga" appearance={appearance} />);
  expect(markup).toContain("--fandom-color:#7DD3FC");
  expect(markup).toContain('data-banner="japanese-waves"');
  expect(markup).toContain("銀");
  for (const icon of ["text:<svg>", "text:\u200b", "text:1234567"]) {
    expect(fandomAppearance.safeParse({ ...appearance, icon }).success).toBe(false);
  }
});

test("community labels preserve Unicode spelling and reject canonically duplicate or unsafe names", () => {
  for (const label of ["銀魂","万事屋","坂田銀時","アニメ","漫画","动画","한국어","एनीमे"]) {
    expect(communityName(20).parse(label)).toBe(label);
  }
  expect(communityName(20).parse("Cafe\u0301")).toBe("Café");
  expect(communityNames(20, 8).safeParse(["CAFÉ", "Cafe\u0301"]).success).toBe(false);
  expect(communityName(20).safeParse("Name\u202e").success).toBe(false);
  expect(communityName(20).safeParse("<script>").success).toBe(false);
  expect(suggestedCommunitySlug("銀魂")).toBe("gintama-jp");
  expect(suggestedCommunitySlug("动画")).toMatch(/^community-[a-z0-9-]+$/);
});

test("content manifests reject duplicate slugs, normalized aliases and unsupported publication keys", () => {
  const today = "2026-12-04";
  expect(parseContentManifest(JSON.stringify(manifest), today).fandom.slug).toBe("gintama");
  expect(() => parseContentManifest(JSON.stringify({ ...manifest, publish: true }), today)).toThrow();
  expect(() => parseContentManifest(JSON.stringify({ ...manifest, tags: [...manifest.tags, manifest.tags[0]] }), today)).toThrow("unique");
  expect(() => parseContentManifest(JSON.stringify({ ...manifest, fandom: { ...manifest.fandom, aliases: ["GIN TAMA", "Gin Tama"] } }), today)).toThrow();
});

test("masonry preserves the server-rendered reading order and card actions remain separate", () => {
  const entry = { id: "one", slug: "fiction", title: "Fiction", summary: "An editorial community", category: "books",
    categoryName: "Books", appearance: automaticAppearance, tags: ["History"], tagSlugs: ["history"], publishedAt: null };
  const html = renderToStaticMarkup(<FandomMasonry>
    <FandomCard entry={entry} actions={<button>Follow Fiction</button>} />
    <FandomCard entry={{ ...entry, slug: "music", title: "Music" }} />
  </FandomMasonry>);
  expect(html).toMatch(/href="\/fandoms\/fiction".*Follow Fiction.*href="\/fandoms\/music"/);
  expect(html).toContain('href="/fandoms?tag=history"');
  expect(html).not.toContain("data-measured");
});

test("spoilers initially render only a collapsed control and archive previews keep partial dates", () => {
  const warning = renderToStaticMarkup(<FandomSpoiler fandom="fiction" id="fake-key" />);
  expect(warning).toContain('aria-expanded="false"');
  expect(warning).toContain("Reveal spoiler");
  expect(warning).not.toContain("fandom-feed-card");
  const story = renderToStaticMarkup(<FandomFeedCard card={{
    kind: "trend", slug: "documented-trend", title: "Documented trend", summary: "Editorial context",
    origin: "earliest_documented", event: { precision: "month", date: "2020-05", detail: "Recorded mention", source: 1 }, ratio: null,
  }} />);
  expect(story).toContain('dateTime="2020-05"');
  expect(story).toContain("/archive/documented-trend#archive-source-1");
  expect(story).not.toContain("2020-05-01");
});
