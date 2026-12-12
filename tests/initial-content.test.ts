import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseContentManifest } from "../src/modules/fandoms/content-import";
import { planContentPreparation, prepareFandomImport, validateContentPreparation } from "../src/modules/fandoms/content-preparation";

const files = ["taxonomy", "resources", "fandoms", "creators", "archive", "packs"];
const source = Object.fromEntries(files.map((file) => [file, JSON.parse(readFileSync(
  new URL("../docs/content/initial/" + file + ".json", import.meta.url), "utf8"),
)]));
const checked = "2026-12-12";

test("valid draft batches resolve dependencies and use existing importer payloads", () => {
  const batch = validateContentPreparation(source, checked);
  const active = batch.fandoms.filter((row) => row.mode === "draft");
  expect(batch.fandoms.length).toBe(20);
  expect(active).toHaveLength(19);
  for (const { slug } of active) {
    const manifest = prepareFandomImport(batch, slug);
    expect(parseContentManifest(JSON.stringify(manifest), checked)).toEqual(manifest);
    expect(manifest.resources.every((row) => row.alternatives.length === 0)).toBe(true);
  }
  expect(() => prepareFandomImport(batch, "gintama")).toThrow("preserved");
  expect(prepareFandomImport(batch, "renegade-immortal").resources.map(({ slug }) => slug)).toEqual(["renegade-qidian-credit"]);
  const plan = planContentPreparation(batch);
  expect(plan.counts.resources.unverified).toEqual(["ann-encyclopedia", "jisho", "series-renegade-immortal"]);
  expect(plan.alternativesAwaitingPublication).toContainEqual({ resource: "anilist", target: "myanimelist" });
  expect(plan.packs).toHaveLength(15);
  expect(plan.packs.every(({ pending, sourceReview }) => pending.length && sourceReview.length === 0)).toBe(true);
});

test("the read-only plan distinguishes reuse, conflicts and publication dependencies", () => {
  const batch = validateContentPreparation(source, checked);
  const plan = planContentPreparation(batch, {
    resources: [
      { slug: "mdn-web-docs", url: "https://developer.mozilla.org/en-US/" },
      { slug: "different-slug", url: "https://web.dev/" },
    ],
    fandoms: [{ slug: "gintama" }], creators: [], archive: [], packs: [],
  });
  expect(plan.existing.resources).toEqual([
    { slug: "mdn-web-docs", existingSlug: "mdn-web-docs", state: "reuse" },
    { slug: "web-dev", existingSlug: "different-slug", state: "review" },
  ]);
  expect(plan.existing.fandoms).toEqual(["gintama"]);
  expect(plan.packs.find(({ slug }) => slug === "gintama-guide")?.pending).not.toContain("fandom:gintama");
});

test("rejects duplicate canonical URLs, invalid dates, and missing references", () => {
  const duplicate = structuredClone(source);
  duplicate.resources.push({ ...duplicate.resources[0], slug: "duplicate-candidate" });
  expect(() => validateContentPreparation(duplicate, checked)).toThrow("Duplicate resource URL");
  const future = structuredClone(source);
  future.archive[0].evidence.checkedAt = "2099-01-01";
  expect(() => validateContentPreparation(future, checked)).toThrow("invalid evidence date");
  const missing = structuredClone(source);
  missing.packs[0].draft.items[0].slug = "missing-candidate";
  expect(() => validateContentPreparation(missing, checked)).toThrow("references unknown missing-candidate");
});
