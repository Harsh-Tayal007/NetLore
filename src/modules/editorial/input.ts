import { z } from "zod";
import { directorySlug } from "../directory/input";
import { directoryRecordInput } from "../directory/seed-input";

export const editorialReasons = {
  broken_link: "Broken link", incorrect_claim: "Incorrect claim", unsafe: "Safety concern", other: "Other",
} as const;

const privateText = (max: number) => z.string().trim().max(max).refine((value) => !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value));
export const editorialNoteInput = privateText(500);

export function resourcePublicationNeedsReason(proposal: { baseRevision: number | null; highRisk: boolean; revertRevision: number | null }) {
  return proposal.baseRevision !== null || proposal.highRisk || proposal.revertRevision !== null;
}
export const revisionNumber = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.int().max(2_147_483_647));
const scopeInput = z.object({ target: z.uuid(), base: revisionNumber });
export const revertInput = scopeInput.extend({ key: z.uuid(), revert: revisionNumber, slug: directorySlug });
export const reviewInput = z.object({
  id: z.uuid(), base: z.union([z.literal("").transform(() => null), revisionNumber]),
  decision: z.enum(["claim", "release", "approve", "reject"]), reason: editorialNoteInput,
}).refine((v) => v.reason.length > 0 || (v.decision !== "reject" && (v.decision !== "approve" || v.base === null)));
export const reportReviewInput = z.object({ id: z.uuid(), state: z.enum(["resolved", "dismissed"]) });
export const voteInput = z.object({ slug: directorySlug, value: z.enum(["-1", "0", "1"]).transform(Number) });
export const reportInput = z.object({ slug: directorySlug, reason: z.enum(["broken_link", "incorrect_claim", "unsafe", "other"]), details: privateText(1000) });
export const snapshotInput = directoryRecordInput.extend({ schemaVersion: z.literal(1) });
export type Snapshot = z.infer<typeof snapshotInput>;

export function validateProposal(form: FormData, today: string) {
  const target = form.get("target");
  const base = form.get("base");
  const scope = target === "" && base === "" ? { target: null, base: null } : scopeInput.safeParse({ target, base }).data;
  const key = z.uuid().safeParse(form.get("key")).data;
  const rawCategories = form.get("categories");
  const categories = typeof rawCategories === "string" && rawCategories.length <= 975 ? rawCategories.split(",").map(s => s.trim()).filter(Boolean) : [];
  const claims = form.getAll("claimType");
  const values = form.getAll("claimValue");
  const urls = form.getAll("claimUrl");
  const dates = form.getAll("claimDate");
  const states = form.getAll("claimStatus");
  const alternatives = form.getAll("alternativeSlug");
  const reasons = form.getAll("alternativeReason");
  if (!key || !scope || claims.length > 16 || alternatives.length > 12 || [values, urls, dates, states].some(fields => fields.length !== claims.length)
    || alternatives.length !== reasons.length) return { issue: { step: 0, message: "The submission form is out of date. Copy your draft before reopening it." } };
  const result = snapshotInput.safeParse({
    schemaVersion: 1, slug: form.get("slug"), canonicalUrl: form.get("url"), title: form.get("title"), description: form.get("description"), categories,
    claims: claims.map((type, i) => ({ type, value: values[i], evidenceUrl: urls[i], observedAt: dates[i], status: states[i] })),
    alternatives: alternatives.map((slug, i) => ({ slug, reason: reasons[i] })),
  });
  if (!result.success) {
    const [field, index, detail] = result.error.issues[0].path;
    if (field === "categories") return { issue: { step: 0, message: "Enter 1–12 directory category slugs, separated by commas." } };
    if (field === "canonicalUrl") return { issue: { step: 0, message: "Enter a public HTTP or HTTPS canonical URL." } };
    if (field === "claims") return { issue: { step: 1, message: typeof index === "number"
      ? `Check source claim ${index + 1}. ${detail === "evidenceUrl" ? "Enter a public HTTP or HTTPS URL." : "Check its label, claim text, observed date and status."}`
      : "Add at least one source claim." } };
    if (field === "alternatives") return { issue: { step: 2, message: "Enter a published resource slug and reason for each alternative." } };
    return { issue: { step: 0, message: "Check the title, resource slug and description." } };
  }
  const record = result.data;
  if (new Set(record.categories).size !== record.categories.length) return { issue: { step: 0, message: "List each category only once." } };
  if (new Set(record.alternatives.map(({ slug }) => slug)).size !== record.alternatives.length || record.alternatives.some(({ slug }) => slug === record.slug))
    return { issue: { step: 2, message: "Use distinct alternatives and leave out the resource you are submitting." } };
  const invalidDate = record.claims.findIndex(({ observedAt }) => observedAt.startsWith("0000") || observedAt > today);
  if (invalidDate !== -1) return { issue: { step: 1, message: `Source claim ${invalidDate + 1} needs a valid observed date on or before ${today}.` } };
  return { input: { ...scope, key, record } };
}

export function parseProposal(form: FormData, today: string) {
  return validateProposal(form, today).input ?? null;
}
