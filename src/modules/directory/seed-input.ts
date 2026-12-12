import { z } from "zod";
import { directorySlug, directoryUrl, verificationState } from "./input";

function text(max: number) {
  return z.string().trim().min(1).max(max).refine((value) => !/[\p{Cc}\uD800-\uDFFF]/u.test(value));
}

const url = z.string().max(2048).transform((value, ctx) => {
  const parsed = directoryUrl(value);
  if (parsed) return parsed.href;
  ctx.addIssue({ code: "custom", message: "Use a public HTTP or HTTPS URL with a domain name." });
  return z.NEVER;
});
const category = z.strictObject({ slug: directorySlug, parent: directorySlug.nullable(), name: text(100) });
const claim = z.strictObject({ type: text(60), value: text(500), evidenceUrl: url, observedAt: z.iso.date(), status: verificationState });
const alternative = z.strictObject({ slug: directorySlug, reason: text(300) });
export const directoryRecordInput = z.strictObject({
  slug: directorySlug, canonicalUrl: url, title: text(140), description: text(800),
  categories: z.array(directorySlug).min(1).max(12),
  claims: z.array(claim).min(1).max(16), alternatives: z.array(alternative).max(12),
});
const seed = z.strictObject({ schemaVersion: z.literal(1), categories: z.array(category).min(1).max(100), resources: z.array(directoryRecordInput).min(1).max(100) });

export type DirectorySeed = z.infer<typeof seed>;
export const MAX_SEED_BYTES = 512 * 1024;
export class SeedError extends Error {}

export function parseDirectorySeed(source: string, today: string): DirectorySeed {
  if (new TextEncoder().encode(source).length > MAX_SEED_BYTES) throw new SeedError("The seed file exceeds 512 KiB.");
  let input: unknown;
  try { input = JSON.parse(source); }
  catch { throw new SeedError("The seed file must be valid JSON."); }
  const result = seed.safeParse(input);
  if (!result.success) {
    const field = result.error.issues[0]?.path.join(".") || "file";
    throw new SeedError(`Invalid directory seed field ${field}.`);
  }
  const { categories, resources } = result.data;
  const categoryMap = new Map(categories.map((row) => [row.slug, row]));
  const resourceSlugs = new Set(resources.map((row) => row.slug));
  const urls = new Set(resources.map((row) => row.canonicalUrl));
  if (categoryMap.size !== categories.length || resourceSlugs.size !== resources.length || urls.size !== resources.length) {
    throw new SeedError("Category slugs, resource slugs, and canonical URLs must be unique.");
  }
  const depths = new Map<string, number>();
  for (const row of categories) {
    let current: typeof row | undefined = row;
    const seen = new Set<string>();
    while (current && seen.size < 8 && !seen.has(current.slug)) {
      seen.add(current.slug);
      if (!current.parent) { depths.set(row.slug, seen.size); break; }
      current = categoryMap.get(current.parent);
    }
    if (!depths.has(row.slug)) throw new SeedError("Categories require known parents, no cycles, and at most eight levels.");
  }
  for (const row of resources) {
    if (new Set(row.categories).size !== row.categories.length || row.categories.some((slug) => !categoryMap.has(slug))) {
      throw new SeedError("Every resource category must appear once in the manifest's category list.");
    }
    if (new Set(row.alternatives.map(({ slug }) => slug)).size !== row.alternatives.length ||
        row.alternatives.some(({ slug }) => slug === row.slug || !resourceSlugs.has(slug))) {
      throw new SeedError("Alternatives must be distinct resources included in the manifest.");
    }
    if (row.claims.some((claim) => claim.observedAt > today || claim.observedAt.startsWith("0000"))) {
      throw new SeedError("Claim observation dates must be valid and cannot be in the future.");
    }
  }
  return { ...result.data, categories: categories.sort((a, b) => depths.get(a.slug)! - depths.get(b.slug)!) };
}
