import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { parseProposal, reportInput, reviewInput, validateProposal, voteInput } from "../src/modules/editorial/input";
import { publicationReasonPolicy } from "../src/modules/editorial/repository";

const today = "2026-12-02";

function proposal() {
  const form = new FormData();
  for (const [key, value] of Object.entries({ target: "", base: "", key: randomUUID(), slug: "web-reference", url: "https://www.iana.org/domains/?utm_source=test",
    title: "Reference", description: "Original description", categories: "web-development, web-standards", claimType: "Coverage",
    claimValue: "An original editorial claim", claimUrl: "https://www.iana.org/domains/", claimDate: today, claimStatus: "documented",
  })) form.set(key, value);
  return form;
}

test("only a routine first alternatives addition gets an automatic revision reason", () => {
  const base = parseProposal(proposal(), today)!.record;
  const payload = { ...base, alternatives: [{ slug: "web-dev", reason: "Related documentation" }] };
  const draft = { base, payload, baseRevision: 1, currentRevision: 1, highRisk: false, revertRevision: null };
  const policy = publicationReasonPolicy(draft);
  expect(policy.reasonRequired).toBe(false);
  expect(reviewInput.safeParse({ id: randomUUID(), base: "1", decision: "approve", reason: policy.automaticReason }).success).toBe(true);
  for (const change of [{ base: null }, { base: payload }, { payload: base }, { highRisk: true }, { revertRevision: 1 },
    { currentRevision: 2 }, { currentRevision: 2, baseRevision: 2 }, { payload: { ...payload, title: "Changed" } },
    { payload: { ...payload, claims: [] } }]) {
    expect(publicationReasonPolicy({ ...draft, ...change })).toEqual({ reasonRequired: true, automaticReason: "" });
  }
});

test("a proposal validates sources, strict references, and matching resource revision", () => {
  const form = proposal();
  expect(parseProposal(form,today)).toMatchObject({ target: null, base: null, record: { canonicalUrl: "https://www.iana.org/domains/", categories: ["web-development", "web-standards"] } });
  form.set("target",randomUUID());
  expect(parseProposal(form,today)).toBeNull();
  form.set("base","2");
  expect(parseProposal(form,today)).toMatchObject({ base: 2 });
  form.set("claimUrl","http://127.0.0.1/private");
  expect(parseProposal(form,today)).toBeNull();
  form.set("claimUrl","https://www.iana.org/");
  form.set("claimDate","2026-12-03");
  expect(parseProposal(form,today)).toBeNull();
});

test("invalid proposals identify which wizard step needs correction", () => {
  const form = proposal();
  form.set("categories", "Anime & Manga");
  expect(validateProposal(form, today).issue).toMatchObject({ step: 0, message: expect.stringContaining("category slugs") });
  form.set("categories", "anime-manga");
  form.set("claimDate", "2026-12-03");
  expect(validateProposal(form, today).issue).toMatchObject({ step: 1, message: expect.stringContaining(today) });
  form.set("claimDate", today);
  form.set("alternativeSlug", "web-reference");
  form.set("alternativeReason", "A duplicate of the current submission");
  expect(validateProposal(form, today).issue).toMatchObject({ step: 2 });
});

test("feedback and decisions only accept supported values", () => {
  expect(reportInput.safeParse({ slug: "web-reference", reason: "incorrect_claim", details: "Private moderation note" }).success).toBe(true);
  expect(reportInput.safeParse({ slug: "web-reference", reason: "other", details: "x".repeat(1001) }).success).toBe(false);
  expect(voteInput.safeParse({ slug: "web-reference", value: "2" }).success).toBe(false);
  expect(voteInput.safeParse({ slug: "web-reference", value: "0" }).data?.value).toBe(0);
  expect(reviewInput.safeParse({ id: randomUUID(), base: "1", decision: "approve", reason: " " }).success).toBe(false);
  expect(reviewInput.safeParse({ id: randomUUID(), base: "", decision: "approve", reason: " " }).success).toBe(true);
  expect(reviewInput.safeParse({ id: randomUUID(), base: "", decision: "reject", reason: " " }).success).toBe(false);
  expect(reviewInput.safeParse({ id: randomUUID(), base: "", decision: "claim", reason: "" }).data?.base).toBeNull();
});
