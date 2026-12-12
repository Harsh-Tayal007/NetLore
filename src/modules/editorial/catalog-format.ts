import { createHash } from "node:crypto";
import { z } from "zod";
import { archiveDocument, archiveKind } from "../archive/input";
import { communityName, normalizedCommunityName } from "../community-names";
import { creatorInput, validateCreatorReferences } from "../creators/input";
import { directorySlug } from "../directory/input";
import { fandomEditInput } from "../fandoms/input";
import { packDraft } from "../starter-packs/input";
import { snapshotInput } from "./input";

const slug = directorySlug;
const list = <T extends z.ZodType>(entry: T) => z.array(entry).max(2000);
const term = z.strictObject({ slug, name: communityName(100) });
const fandomLink = z.strictObject({ kind: z.enum(["resource", "archive"]), slug, spoiler: z.boolean() });
const format = z.strictObject({
  version: z.literal(1),
  directoryCategories: list(term.extend({ parent: slug.nullable() })),
  fandomCategories: list(term),
  tags: list(term.extend({ aliases: z.array(communityName(60)).max(8) })),
  resources: list(snapshotInput),
  fandoms: list(z.strictObject({ slug, draft: fandomEditInput, links: z.array(fandomLink).max(2000) })),
  archive: list(z.strictObject({ slug, kind: archiveKind, document: archiveDocument })),
  creators: list(z.strictObject({ slug, draft: creatorInput })),
  packs: list(z.strictObject({ slug, draft: packDraft })),
});

export type EditorialCatalog = z.infer<typeof format>;
export const maxCatalogBytes = 8 * 1024 * 1024;

export function parseEditorialCatalog(input: unknown): EditorialCatalog {
  const parsed = format.safeParse(input);
  if (!parsed.success) throw new Error("Invalid catalog field: " + parsed.error.issues[0].path.join("."));
  const catalog = parsed.data;
  const keys = Object.fromEntries(Object.entries(catalog).flatMap(([group, rows]) => Array.isArray(rows)
    ? [[group, new Set(rows.map(({ slug }) => slug))]] : []));
  for (const [group, ids] of Object.entries(keys)) {
    if (ids.size !== (catalog[group as Exclude<keyof EditorialCatalog, "version">]).length) throw new Error("Duplicate catalog slug in " + group);
  }
  const unique = (values: string[]) => new Set(values).size === values.length;
  const references = (values: string[], group: string) => unique(values) && values.every((id) => keys[group].has(id));
  const categoryMap = new Map(catalog.directoryCategories.map((row) => [row.slug, row]));
  const ordered: EditorialCatalog["directoryCategories"] = [];
  const depths = new Map<string, number>();
  function place(id: string, ancestors: Set<string>) {
    const known = depths.get(id);
    if (known !== undefined) return known;
    const row = categoryMap.get(id);
    if (!row || ancestors.has(id) || ancestors.size >= 8) throw new Error("Invalid directory category ancestry.");
    const depth: number = row.parent ? 1 + place(row.parent, new Set([...ancestors, id])) : 1;
    if (depth > 8) throw new Error("Invalid directory category ancestry.");
    depths.set(id, depth);
    ordered.push(row);
    return depth;
  }
  for (const { slug } of catalog.directoryCategories) place(slug, new Set());
  catalog.directoryCategories = ordered;

  const today = new Date().toISOString().slice(0, 10);
  if (!unique(catalog.resources.map(({ canonicalUrl }) => canonicalUrl))) throw new Error("Duplicate catalog resource URL.");
  for (const record of catalog.resources) {
    if (!references(record.categories, "directoryCategories") || !references(record.alternatives.map(({ slug }) => slug), "resources")
      || record.alternatives.some(({ slug }) => slug === record.slug) || record.claims.some(({ observedAt }) => observedAt > today || observedAt.startsWith("0000"))) {
      throw new Error("Invalid categories, evidence or alternatives for " + record.slug);
    }
  }
  const groups = { resource: "resources", archive: "archive", fandom: "fandoms", creator: "creators" };
  const recordsExist = (items: { kind: keyof typeof groups; slug: string }[]) =>
    unique(items.map(({ kind, slug }) => kind + ":" + slug)) && items.every(({ kind, slug }) => keys[groups[kind]].has(slug));
  for (const row of catalog.fandoms) {
    if (!references([row.draft.category], "fandomCategories") || !references(row.draft.tags, "tags") || !recordsExist(row.links)) {
      throw new Error("Invalid fandom references for " + row.slug);
    }
  }
  const tagNames = catalog.tags.flatMap((row) => [row.name, ...row.aliases].map(normalizedCommunityName));
  if (!unique(tagNames)) throw new Error("Duplicate tag name or alias.");
  const accounts: string[] = [];
  for (const row of catalog.creators) {
    const { payload } = validateCreatorReferences(row.draft);
    if (!payload || !recordsExist(row.draft.links) || row.draft.accounts.filter(({ primary }) => primary).length !== 1) {
      throw new Error("Invalid creator references for " + row.slug);
    }
    for (const account of payload.accounts) accounts.push(account.url!);
  }
  if (!unique(accounts)) throw new Error("Duplicate creator account URL.");
  for (const row of catalog.archive) {
    if (row.document.ratio && row.kind !== "ratio") throw new Error("Unexpected ratio for " + row.slug);
  }
  for (const row of catalog.packs) {
    if (!references(row.draft.tags, "tags") || (row.draft.fandom && !keys.fandoms.has(row.draft.fandom))
      || !recordsExist(row.draft.items)) throw new Error("Invalid starter pack references for " + row.slug);
  }
  return catalog;
}

export function catalogDigest(catalog: EditorialCatalog) {
  return createHash("sha256").update(JSON.stringify(catalog)).digest("hex");
}
