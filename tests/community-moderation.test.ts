import { expect, test } from "vitest";
import { communityAppeal, communityDecision, communityReport, evidenceLink, reportHref } from "../src/modules/moderation/input";

test("evidence accepts only public HTTPS URLs without credentials, query or fragment", () => {
  expect(evidenceLink(" https://developer.mozilla.org/en-US/docs ")).toBe("https://developer.mozilla.org/en-US/docs");
  expect(evidenceLink("")).toBeNull();
  for (const value of ["file:///readme", "http://mozilla.org", "https://127.0.0.1/a", "https://host.internal/a",
    "https://user:password@mozilla.org/", "https://mozilla.org/?token=x", "https://mozilla.org/#note"]) {
    expect(evidenceLink(value)).toBeUndefined();
  }
});
test("report and decision validation admit only public target kinds and explicit decisions", () => {
  const report = { kind: "pack", slug: "intro", fandom: null, reason: "incorrect_claim", details: "Look here", evidence: "" };
  expect(communityReport.parse(report).evidence).toBeNull();
  for (const kind of ["library","mutual","orbit","unknown"]) expect(communityReport.safeParse({ ...report,kind }).success).toBe(false);
  expect(communityReport.safeParse({ ...report, slug: "../private" }).success).toBe(false);
  expect(reportHref("pack","intro")).toBe("/report?kind=pack&slug=intro");
  const id = "59f08a6c-fb0f-4428-8321-865d8ad1908b";
  const decision = { id, version: "2", action: "correction", assignee: "", note: "" };
  expect(communityDecision.safeParse(decision).success).toBe(false);
  expect(communityDecision.parse({ ...decision, note: "Check the source." }).version).toBe(2);
  expect(communityDecision.safeParse({ ...decision, action: "assign" }).success).toBe(false);
  expect(communityAppeal.safeParse({ previous: id, details: " " }).success).toBe(false);
});
