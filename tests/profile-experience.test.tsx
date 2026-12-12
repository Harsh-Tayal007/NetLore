import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ContributorIdentity } from "../src/components/contributor-identity";
import { ContributionActivity } from "../src/components/contribution-activity";
import { ResourceAvailability } from "../src/components/resource-availability";
import { DocSection } from "../src/app/(public)/docs/doc-section";
import { docFor } from "../src/content/docs";
import { contributionWindow } from "../src/modules/contributors/contribution-window";

test("activity windows begin on a UTC Monday and end before the next UTC day", () => {
  const now = new Date("2026-11-29T20:30:00-05:00");
  const week = contributionWindow("26", now);
  expect(week.weeks).toBe(26);
  expect(week.days).toHaveLength(176);
  expect(new Date(week.from).getUTCDay()).toBe(1);
  expect(week.days.at(-1)).toBe("2026-11-30");
  expect(week.through).toBe("2026-12-01");
  expect(contributionWindow("52", now).weeks).toBe(52);
  expect(contributionWindow(["26", "52"], now).weeks).toBe(12);
});

test("identity shows chosen usernames only and credit activity has an accessible reading view", () => {
  const generated = "user_aabbccaabbccaabbccaabbcc";
  expect(renderToStaticMarkup(<ContributorIdentity name="Avery" handle={generated} />)).not.toContain(generated);
  expect(renderToStaticMarkup(<ContributorIdentity name="Avery" handle="avery" />)).toContain("@avery");
  const range = contributionWindow("12", new Date("2026-11-30T04:00:00Z"));
  const calendar = renderToStaticMarkup(<ContributionActivity path="/u/avery" {...range} activity={[{ day: "2026-11-30", count: 2 }]} />);
  expect(calendar).toContain('href="/u/avery?weeks=26"');
  expect(calendar).toContain("Days with published credits");
  expect(calendar).toContain("2026-11-30 UTC · 2 published credits");
  const empty = renderToStaticMarkup(<ContributionActivity path="/u/avery" {...range} activity={[]} />);
  expect(empty).toContain("No public credits were recorded");
  expect(empty).not.toContain("contribution-calendar");
});

test("the Library handbook preserves its anchor, interactive example, and membership comparisons", () => {
  const item = docFor("library")!.sections.find(({ id }) => id === "collections-tags")!;
  const html = renderToStaticMarkup(<DocSection item={item} slug="library" number={3} />);
  expect(html).toContain('id="collections-tags"');
  expect(html).toContain('aria-current="step"');
  expect(html).toContain("Try a membership example");
  expect(html).toContain("Remove from this collection");
  expect(html).toContain("Delete bookmark everywhere");
});

test("staff see outcome counts from recorded resource checks and public history stays available", () => {
  const checkedAt = new Date("2026-11-30T04:00:00Z");
  const monitoring = { summary: null, history: [
    { id: "1", checked_at: checkedAt, outcome: "up" as const, status: 200, reason_code: "" },
    { id: "2", checked_at: checkedAt, outcome: "blocked" as const, status: 403, reason_code: "" },
  ] };
  const staff = renderToStaticMarkup(<ResourceAvailability monitoring={monitoring} showBreakdown />);
  expect(staff).toContain("2 recent recorded checks for this revision");
  expect(staff).toContain('max="2" value="1" aria-label="Access limited share of recent checks"');
  expect(staff).toContain("Recorded check history");
  const resource = renderToStaticMarkup(<ResourceAvailability monitoring={monitoring} />);
  expect(resource).toContain("HTTP 403");
  expect(resource).not.toContain("<meter");
});
