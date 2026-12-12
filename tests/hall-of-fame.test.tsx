import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { GET as redirectNotable } from "../src/app/(public)/culture/notable/route";
import { HallOfFameCharts } from "../src/components/hall-of-fame-charts";

const ranked = [
  { slug: "first-entry", title: "First entry", summary: "Editorial context", score: 6 },
  { slug: "balanced-entry", title: "Balanced entry", summary: "Editorial context", score: 0 },
  { slug: "third-entry", title: "Third entry", summary: "Editorial context", score: -3 },
];

test("the ranked chart preserves order, shows exact signed scores, and scales both sides from zero", () => {
  const html = renderToStaticMarkup(<HallOfFameCharts entries={ranked} />);
  expect([...html.matchAll(/href="\/archive\/([^"]+)"/g)].map((match) => match[1])).toEqual(ranked.map(({ slug }) => slug));
  expect(html).toContain('left-1/2 bg-ok" style="width:50%"');
  expect(html).toContain('right-1/2 bg-bad" style="width:25%"');
  expect(html).toMatch(/NetLore vote score <\/span>\+6/);
  expect(html).toMatch(/NetLore vote score <\/span>0/);
  expect(html).toMatch(/NetLore vote score <\/span>-3/);
  expect([...html.matchAll(/data-place="(\d)"/g)].map((match) => match[1])).toEqual(["1", "2", "3"]);
  expect(html.match(/<dd class="font-mono">1<\/dd>/g)).toHaveLength(3);
});

test("zero-score results keep their rank and have no fabricated bar length", () => {
  const html = renderToStaticMarkup(<HallOfFameCharts entries={[ranked[1]]} />);
  expect(html).toContain("Balanced entry");
  expect(html).toContain("NetLore vote score </span>0");
  expect(html).not.toMatch(/width:|NaN|Infinity/);
  expect(html.match(/<dd class="font-mono">0<\/dd>/g)).toHaveLength(2);
  expect(html).toContain('<dd class="font-mono">1</dd>');
});

test.each([
  ["", "/culture/hall-of-fame"],
  ["?limit=20", "/culture/hall-of-fame?limit=20"],
  ["?limit=20&limit=10", "/culture/hall-of-fame"],
  ["?limit=//other.example&next=https://other.example/", "/culture/hall-of-fame"],
])("legacy notable address preserves only a valid chart size (%s)", (query, expected) => {
  const response = redirectNotable(new Request("http://localhost:3000/culture/notable" + query));
  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe(expected);
});
