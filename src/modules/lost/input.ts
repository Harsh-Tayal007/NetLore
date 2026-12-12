import { z } from "zod";
import { directorySlug, directoryUrl } from "../directory/input";
import { evidenceLink } from "../moderation/input";
import { searchText } from "../search/input";

export const lostPath = "/lost-and-found";
export const lostKinds = { website: "Missing website", post: "Deleted post", service: "Discontinued service", relocation: "Relocated resource" } as const;
export const lostStatuses = { searching: "Searching", possible_match: "Possible Match", found: "Found", unresolved: "Unresolved", closed: "Closed" } as const;
export const lostKind = z.enum(["website","post","service","relocation"]);
export const lostStatus = z.enum(["searching","possible_match","found","unresolved","closed"]);
const text = (max: number, min = 0) => z.string().trim().min(min).max(max)
  .refine((value) => !/[\p{Cc}\p{Cs}]/u.test(value.replace(/[\t\r\n]/g,"")));
const slug = z.union([z.literal("").transform(() => null),directorySlug]);
const source = z.string().max(2048).transform((value) => {
  const clean = value.trim();
  if (!clean) return null;
  return /[?#]/.test(clean) ? undefined : directoryUrl(clean)?.href;
}).refine((value) => value !== undefined);
const evidence = z.string().max(2048).transform(evidenceLink).refine((value) => value !== undefined);
const tags = z.string().max(255).transform((value) => value.split(",").map((tag) => tag.trim().normalize("NFC")).filter(Boolean))
  .refine((items) => items.length<=8 && items.every((item) => /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} -]{0,31}$/u.test(item)))
  .transform((items) => [...new Map(items.map((item) => [item.toLowerCase(),item])).values()]);

export const lostRequest = z.object({ kind: lostKind, title: text(120,3).refine((value) => !/[\r\n\t]/.test(value)),
  description: text(1600,12), original: source, evidence, approximate: z.string().max(10).trim()
    .refine((value) => !value || (/^(?!0000)\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)
      && z.iso.date().safeParse(value.length===4 ? value+"-01-01" : value.length===7 ? value+"-01" : value).success))
    .transform((value) => value || null), tags, archive: slug,
}).refine((value) => !!(value.original || value.evidence || value.archive));
export const lostLead = z.object({ id: z.uuid(), evidence: evidence.refine((value): value is string => typeof value === "string"),
  detail: text(1200,12), snapshot: evidence, resource: slug, archive: slug });
export const lostDecisions = { publish: "Publish as Searching", reject: "Reject request", withdraw: "Withdraw from public view",
  possible_match: "Publish as Possible Match", found: "Confirm Found", unresolved: "Mark Unresolved", closed: "Close request",
  reopen: "Reopen search", reject_lead: "Reject suggestion" } as const;
export const lostReview = z.object({ id: z.uuid(), version: z.string().regex(/^[1-9][0-9]{0,9}$/).transform(Number).pipe(z.number().max(2147483647)),
  action: z.enum(["publish","reject","withdraw","possible_match","found","unresolved","closed","reopen","reject_lead"]),
  lead: z.union([z.uuid(),z.literal("").transform(() => null)]), note: text(600,1) });
export const lostFilters = z.object({ q: searchText, kind: lostKind.optional(), status: lostStatus.optional(), archive: directorySlug.optional(),
  tag: searchText.optional(), after: z.uuid().optional() });
export type LostRequest = z.infer<typeof lostRequest>;
export type LostLead = z.infer<typeof lostLead>;
export type LostReview = z.infer<typeof lostReview>;
export type LostFilters = z.infer<typeof lostFilters>;
export type LostKind = keyof typeof lostKinds;
export type LostStatus = keyof typeof lostStatuses;
