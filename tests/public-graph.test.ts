import { expect, test } from "vitest";
import { graphHref, graphId, graphPositions, readGraphBranches } from "../src/modules/public-graph/model";

test("graph URLs allow only published record kinds and bounded, unique editorial branches", () => {
  for (const invalid of ["contact:test", "bookmark:test", "fandom:../../admin", "fandom:slug:extra", ["fandom:test"]]) {
    expect(readGraphBranches(invalid, "fandom:other")).toEqual([]);
  }
  const branches = readGraphBranches("pack:one", ["fandom:two", "creator:three", "resource:four"]);
  expect(branches.map(graphId)).toEqual(["pack:one", "fandom:two", "creator:three"]);
  expect(graphHref(branches)).toBe("/graph?focus=pack%3Aone&expand=fandom%3Atwo&expand=creator%3Athree");
  expect(readGraphBranches("fandom:two", ["fandom:two", "creator:three"]).map(graphId)).toEqual(["fandom:two", "creator:three"]);
});

test("radial and grouped placement is deterministic and distinguishes overlapping slugs", () => {
  const nodes = [{ kind: "fandom", slug: "same", title: "One", description: "" },
    { kind: "creator", slug: "same", title: "Two", description: "" }] as const;
  expect(graphPositions(nodes, false, graphId(nodes[0]))["fandom:same"]).toEqual({ x: 0, y: 0 });
  const grouped = graphPositions(nodes, true);
  expect(grouped["fandom:same"].x).not.toBe(grouped["creator:same"].x);
  expect(graphPositions(nodes, true)).toEqual(grouped);
});
