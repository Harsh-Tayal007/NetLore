import { expect, test } from "vitest";
import { packFilters, parsePackForm } from "../src/modules/starter-packs/input";

test("starter pack drafts preserve Unicode and ordered public references", () => {
  const form = new FormData();
  form.set("title", " Café 銀魂 ");
  form.set("description", "Editorial context");
  form.set("banner", "atlas");
  form.append("tags", "anime");
  const items = [{ kind: "archive", slug: "history" }, { kind: "creator", slug: "illustrator" }];
  form.set("items", JSON.stringify(items));
  expect(parsePackForm(form)).toMatchObject({ title: "Café 銀魂", fandom: null, items });
  form.set("items", JSON.stringify([...items, items[0]]));
  expect(parsePackForm(form)).toBeUndefined();
  form.set("items", JSON.stringify([{ kind: "bookmark", slug: "private" }]));
  expect(parsePackForm(form)).toBeUndefined();
  form.set("items", "{");
  expect(parsePackForm(form)).toBeUndefined();
});

test("starter pack filters normalize search and admit only public kinds and valid slugs", () => {
  expect(packFilters({ q: " Café ", kind: "creator", fandom: "anime", tag: "art", after: "../draft" }))
    .toEqual({ query: "Café", kind: "creator", fandom: "anime", tag: "art", after: undefined });
  expect(packFilters({ kind: "mutuals", q: ["hidden", "other"] })).toMatchObject({ query: "", kind: undefined });
});
