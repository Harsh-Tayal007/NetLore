import { z } from "zod";
import { directorySlug, directoryUrl } from "../directory/input";

export const reportTargets = {
  fandom: { label: "Fandom", publicPath: "/fandoms/", staffPath: "/admin/fandoms/" },
  creator: { label: "Creator", publicPath: "/creators/", staffPath: "/admin/creators/" },
  pack: { label: "Starter pack", publicPath: "/starter-packs/", staffPath: "/admin/starter-packs/" },
  resource: { label: "Resource", publicPath: "/resources/", staffPath: "/admin/resources/" },
  archive: { label: "Archive entry", publicPath: "/archive/", staffPath: "/admin/archive/" },
} as const;
export const reportKinds = z.enum(["fandom","creator","pack","resource","archive"]);
export const reportReasons = {
  incorrect_claim: "Incorrect or outdated information", misattribution: "Incorrect attribution",
  broken_link: "Broken link", unsafe: "Safety concern", inappropriate: "Inappropriate content", other: "Other",
} as const;
const reason = z.enum(Object.keys(reportReasons) as (keyof typeof reportReasons)[]);
const formText = (limit: number) => z.string().trim().max(limit)
  .refine((value) => !/[\p{Cs}\p{Cc}]/u.test(value.replace(/[\t\n\r]/g,"")));
export function evidenceLink(value: string) {
  const raw = value.trim();
  if (!raw) return null;
  const link = directoryUrl(raw);
  return link?.href.startsWith("https://") && !/[?#]/.test(raw) && !/[?#]/.test(link.href) ? link.href : undefined;
}
export const reportTarget = z.object({ kind: reportKinds, slug: directorySlug });
export const communityReport = reportTarget.extend({
  fandom: directorySlug.nullable(), reason, details: formText(1000),
  evidence: z.string().max(2048).transform(evidenceLink).refine((url) => url !== undefined),
});
export const reportDecisions = {
  correction: "Request correction", resolved: "Resolve", dismissed: "Dismiss", withdraw: "Withdraw published record",
  restore: "Accept appeal and restore", claim: "Claim", assign: "Assign", release: "Release",
} as const;
export const communityDecision = z.object({
  id: z.uuid(), version: z.string().regex(/^[1-9][0-9]{0,9}$/).transform(Number).pipe(z.number().max(2147483647)),
  action: z.enum(["claim","assign","release","correction","resolved","dismissed","withdraw","restore"]),
  assignee: formText(80), note: formText(500),
}).refine((item) => item.action === "assign" ? !!item.assignee : ["claim","release"].includes(item.action) || !!item.note);
export const communityAppeal = z.object({
  previous: z.uuid(), details: formText(1000).refine(Boolean),
});
export const reportStates = z.enum(["open","correction","resolved","dismissed","withdrawn"]);
export const stateLabels = { open: "Open", correction: "Correction requested", resolved: "Resolved", dismissed: "Dismissed", withdrawn: "Withdrawn" };

export function reportHref(kind: keyof typeof reportTargets, slug: string) {
  return "/report?" + new URLSearchParams({ kind, slug });
}
