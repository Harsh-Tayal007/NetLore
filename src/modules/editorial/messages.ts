export const editorialMessages: Record<string, string> = {
  ok: "Saved.", published: "Published a new revision.", denied: "You do not have permission for this action.",
  self_review: "Another staff member must review this item.", assigned: "Another reviewer has claimed this proposal.",
  already_reviewed: "A different staff member must make the next decision.",
  reason_required: "Enter a review reason for this decision.",
  second_required: "Approval recorded. A second independent reviewer is required before publication.",
  conflict: "This item changed or conflicts with an existing resource. Reload and check the current revision.",
  verification_required: "This action requires an email-verified account.", invalid: "Check the fields, category slugs, and source links.",
  not_found: "This item is unavailable.", rate_limited: "You have reached the action limit. Try again later.",
  unavailable: "The change could not be saved. Try again later.",
};

export function editorialMessage(value: unknown) {
  return typeof value === "string" && Object.hasOwn(editorialMessages, value) ? editorialMessages[value] : undefined;
}

const publicationReasons: Record<string, string> = {
  ok: "Eligible to publish",
  self_review: "Independent review requires a different Owner or Admin to publish this draft.",
  assigned: "Another reviewer has claimed this proposal. Ask them to publish it or release it.",
  already_reviewed: "You already reviewed this proposal. Ask another eligible reviewer to continue.",
  individual_review: "This proposal needs two independent approvals. Open its individual review.",
  stale: "The base revision changed. Open the record and prepare an updated proposal.",
  target_unavailable: "The original Resource is unavailable. Check its publication status.",
  invalid_payload: "Check the proposal’s sources, categories and linked Resources.",
  duplicate: "A Resource already uses this slug or URL. Resolve the duplicate in individual review.",
  denied: "An Owner or authorized Admin must publish this draft.",
  conflict: "The draft conflicts with a current record. Open individual review for details.",
  not_pending: "This proposal is no longer pending. Refresh the queue.",
};

export function publicationReason(status: string, highRisk = false) {
  if (highRisk && status === "self_review") return publicationReasons.individual_review;
  return Object.hasOwn(publicationReasons, status) ? publicationReasons[status]
    : "Eligibility could not be verified. Reload or open individual review.";
}
