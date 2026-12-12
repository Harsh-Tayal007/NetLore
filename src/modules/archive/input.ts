import { z } from "zod";
import { directorySlug, directoryUrl } from "../directory/input";

export const archiveKinds = { trend: "Trend", meme: "Meme", ratio: "Ratio", iconic: "Notable post", thread: "Thread" } as const;
export const originStatuses = {
  unknown: "Unknown", earliest_documented: "Earliest documented", probable: "Probable",
  confirmed: "Confirmed", disputed: "Disputed",
} as const;
export const sourceStatuses = { unknown: "Unknown", available: "Available", removed: "Removed" } as const;
export const ratioRelations = { reply: "Reply", quote: "Quote", self: "Same author" } as const;
export const archiveKind = z.enum(["trend", "meme", "ratio", "iconic", "thread"]);
export const archiveDecision = z.enum(["publish", "reject", "hide", "hide_counts"]);
export const archiveRevision = z.string().regex(/^[1-9][0-9]{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const maxSources = 8;
const maxEvents = 12;
const text = (max: number) => z.string().trim().min(1).max(max);
const reference = z.number().int().min(1).max(maxSources).nullable();
const date = z.iso.date().refine((value) => !value.startsWith("0000"));
const sourceUrl = z.string().max(2048).transform((value, ctx) => {
  const url = directoryUrl(value.trim());
  if (url) return url.href;
  ctx.issues.push({ code: "custom", message: "Use a public HTTP or HTTPS source URL.", input: value });
  return z.NEVER;
});
const event = z.object({
  precision: z.enum(["unknown", "year", "month", "day"]),
  date: z.string().max(10).nullable(),
  detail: text(500),
  source: reference,
}).refine(({ precision, date: value }) => {
  if (precision === "unknown") return value === null;
  if (precision === "year") return !!value && /^\d{4}$/.test(value) && date.safeParse(`${value}-01-01`).success;
  if (precision === "month") return !!value && /^\d{4}-\d{2}$/.test(value) && date.safeParse(`${value}-01`).success;
  return date.safeParse(value).success;
}, { path: ["date"], message: "Use a valid date matching its selected precision." });

const likes = z.string().regex(/^(0|[1-9][0-9]{0,18})$/)
  .refine((value) => value.length < 19 || value <= "9223372036854775807").nullable();
const ratio = z.object({
  originalUrl: sourceUrl, responseUrl: sourceUrl,
  relation: z.enum(["reply", "quote", "self"]),
  observed: date.refine((value) => value <= new Date().toISOString().slice(0, 10), {
    message: "Use today's date in UTC or an earlier observation date.",
  }),
  originalLikes: likes, responseLikes: likes,
  source: z.number().int().min(1).max(maxSources),
}).refine(({ originalUrl, responseUrl }) => originalUrl.split("#", 1)[0] !== responseUrl.split("#", 1)[0], {
  path: ["responseUrl"], message: "Use links to two distinct posts.",
});
export type RatioObservation = z.infer<typeof ratio>;

export const archiveDocument = z.object({
  title: text(140),
  summary: text(1200),
  sources: z.array(z.object({
    url: sourceUrl, context: text(500), observed: date.nullable(), availability: z.enum(["unknown", "available", "removed"]),
  })).max(maxSources),
  events: z.array(event).max(maxEvents),
  origin: z.object({
    status: z.enum(["unknown", "earliest_documented", "probable", "confirmed", "disputed"]),
    justification: z.string().trim().max(500), source: reference,
  }),
  ratio: ratio.optional(),
}).superRefine(({ sources, events, origin, ratio }, ctx) => {
  for (const [index, item] of events.entries()) {
    if (item.source && item.source > sources.length) {
      ctx.addIssue({ code: "custom", path: ["events", index, "source"], message: "Choose a source from this draft." });
    }
  }
  if ((origin.source && origin.source > sources.length) ||
      (origin.status !== "unknown" && (!origin.source || !origin.justification))) {
    ctx.addIssue({ code: "custom", path: ["origin"], message: "A stated origin needs an explanation and a source from this draft." });
  }
  if (ratio && ratio.source > sources.length) {
    ctx.addIssue({ code: "custom", path: ["ratio", "source"], message: "Choose evidence from this draft for the ratio observation." });
  }
});
export type ArchiveDocument = z.infer<typeof archiveDocument>;

export const archiveProposal = z.object({
  slug: directorySlug, kind: archiveKind, request: z.uuid(), create: z.boolean(), base: archiveRevision.nullable(),
  document: archiveDocument,
}).refine(({ kind, document }) => !document.ratio || kind === "ratio", {
  path: ["kind"], message: "Only ratio entries can include a manual ratio observation.",
});

export function readArchiveProposal(form: FormData) {
  const keys = form.getAll("source-key");
  const eventKeys = form.getAll("event-key");
  if (keys.length > maxSources || eventKeys.length > maxEvents) return undefined;
  const value = (name: string) => form.get(name);
  const source = (name: string) => {
    const key = value(name);
    return key === "" || key === null ? null : keys.indexOf(key) + 1;
  };
  return archiveProposal.safeParse({
    slug: value("slug"), kind: value("kind"), request: value("request"),
    create: value("create") === "true", base: value("base") || null,
    document: {
      title: value("title"), summary: value("summary"),
      origin: { status: value("origin-status"), justification: value("origin-note"), source: source("origin-source") },
      ratio: value("ratio-enabled") === "on" ? {
        originalUrl: value("ratio-original"), responseUrl: value("ratio-response"),
        relation: value("ratio-relation"), observed: value("ratio-date"),
        originalLikes: value("ratio-original-likes") || null, responseLikes: value("ratio-response-likes") || null,
        source: source("ratio-source"),
      } : undefined,
      sources: keys.map((key) => ({
        url: value(`source-url-${key}`), context: value(`source-context-${key}`),
        observed: value(`source-date-${key}`) || null, availability: value(`source-status-${key}`),
      })),
      events: eventKeys.map((key) => ({
        precision: value(`event-precision-${key}`), date: value(`event-date-${key}`) || null,
        detail: value(`event-detail-${key}`), source: source(`event-source-${key}`),
      })),
    },
  });
}
