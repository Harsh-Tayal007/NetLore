import { expect, test } from "vitest";
import { fandomHref, readFandomMutation } from "../src/modules/fandoms/input";
import { topicFor } from "../src/content/docs";

function fields(values: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
}

test("fandom drafts normalize identity keys and validate reserved names", () => {
  const draft = { operation: "create", slug: "Sci Fi", title: "Science fiction", summary: "Summary", introduction: "Introduction",
    category: "fiction", aliases: "SF stories, Sci-Fi" };
  expect(readFandomMutation(fields(draft))).toMatchObject({ slug: "sci-fi", payload: { aliases: ["SF stories"] } });
  expect(readFandomMutation(fields({ ...draft, slug: "manage" }))).toBeUndefined();
  expect(readFandomMutation(fields({ ...draft, aliases: "tag" }))).toBeUndefined();
});

test("association approvals need the exact proposal and never accept an arbitrary route", () => {
  const reference = fields({ operation: "propose", slug: "science-fiction", expected: "2", kind: "archive", reference: "//other.example", spoiler: "on" });
  expect(readFandomMutation(reference)).toBeUndefined();
  reference.set("reference", "historical-event");
  expect(readFandomMutation(reference)?.payload).toEqual({ kind: "archive", reference: "historical-event", spoiler: true });
  reference.set("operation", "approve");
  expect(readFandomMutation(reference)).toBeUndefined();
});

test("fandom filters survive pagination and contextual help resolves", () => {
  expect(fandomHref("SF & fantasy", "fiction", "sci-fi")).toBe("/fandoms?q=SF+%26+fantasy&category=fiction&after=sci-fi");
  expect(topicFor("fandoms.following").href).toBe("/docs/fandoms#following");
});
