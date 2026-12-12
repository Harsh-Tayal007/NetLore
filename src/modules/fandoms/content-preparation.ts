import { z } from "zod";
import { archiveDocument, archiveKind } from "../archive/input";
import { communityName, normalizedCommunityName } from "../community-names";
import { creatorInput, validateCreatorReferences } from "../creators/input";
import { directorySlug, directoryUrl } from "../directory/input";
import { packDraft } from "../starter-packs/input";
import { parseContentManifest } from "./content-import";
import { fandomEditInput, fandomSlug } from "./input";

const url = z.string().max(2048).refine((value) => value.startsWith("https://") && !!directoryUrl(value), "Use a public HTTPS URL.");
const text = z.string().trim().min(1).max(800);
const evidence = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("verified"), url, checkedAt: z.iso.date() }),
  z.strictObject({ status: z.literal("unverified"), url, checkedAt: z.null() }),
]);
const term = z.strictObject({ slug: directorySlug, name: communityName(60) });
const refs = z.array(directorySlug).max(24);
const taxonomy = z.strictObject({ directory: z.array(term), fandom: z.array(term), tags: z.array(term) });
const resource = z.strictObject({
  slug: directorySlug, title: text.max(140), url, description: text, category: directorySlug, tags: refs,
  evidence, alternatives: z.array(z.strictObject({ slug: directorySlug, reason: text.max(300) })).max(12),
});
const fandom = z.strictObject({
  slug: fandomSlug, mode: z.enum(["draft", "preserve"]), draft: fandomEditInput,
  originalName: text.max(140), evidence, resources: refs.min(1), creators: refs, packs: refs,
});
const creator = z.strictObject({
  slug: directorySlug, affiliation: z.enum(["official-franchise", "official-project", "independent-community"]),
  profile: creatorInput, evidence,
});
const archive = z.strictObject({
  slug: directorySlug, kind: archiveKind.exclude(["ratio"]), document: archiveDocument, evidence,
});
const pack = z.strictObject({ slug: directorySlug, draft: packDraft });

const preparation = z.strictObject({
  taxonomy, resources: z.array(resource).min(1).max(150), fandoms: z.array(fandom).min(1).max(30),
  creators: z.array(creator).max(70), archive: z.array(archive).max(40), packs: z.array(pack).max(25),
});
export type Preparation = z.infer<typeof preparation>;
const canonical = (value: string) => directoryUrl(value)?.href ?? value;
export class ContentPreparationError extends Error {}

export function validateContentPreparation(input: unknown, today = new Date().toISOString().slice(0, 10)) {
  const parsed = preparation.safeParse(input);
  if (!parsed.success) throw new ContentPreparationError("Invalid draft field: " + parsed.error.issues[0].path.join("."));
  const batch = parsed.data;
  const records = {
    resource: batch.resources, fandom: batch.fandoms, creator: batch.creators, archive: batch.archive, pack: batch.packs,
  };
  for (const [kind, rows] of Object.entries(records)) requireUnique(rows.map(({ slug }) => slug), kind);
  for (const [kind, rows] of Object.entries(batch.taxonomy)) {
    requireUnique(rows.map(({ slug }) => slug), kind + " taxonomy slug");
    requireUnique(rows.map(({ name }) => normalizedCommunityName(name)), kind + " taxonomy label");
  }
  requireUnique(batch.resources.map(({ url }) => canonical(url)), "resource URL");
  requireUnique(batch.fandoms.flatMap(({ slug, draft }) => [...new Set([slug, ...draft.aliases.map(normalizedCommunityName)])]), "fandom alias");

  const references = (available: readonly { slug: string }[], needed: string[], label: string) => {
    requireUnique(needed, label);
    for (const slug of needed) if (!available.some((row) => row.slug === slug)) throw new ContentPreparationError(label + " references unknown " + slug + ".");
  };
  for (const row of [...batch.resources, ...batch.fandoms, ...batch.creators, ...batch.archive]) {
    if (row.evidence.checkedAt && (row.evidence.checkedAt > today || row.evidence.checkedAt.startsWith("0000"))) {
      throw new ContentPreparationError(row.slug + " has an invalid evidence date.");
    }
  }
  for (const row of batch.resources) {
    references(batch.taxonomy.directory, [row.category], row.slug + " category");
    references(batch.taxonomy.tags, row.tags, row.slug + " tags");
    references(batch.resources, row.alternatives.map(({ slug }) => slug), row.slug + " alternatives");
    if (row.alternatives.some(({ slug }) => slug === row.slug)) throw new ContentPreparationError(row.slug + " cannot be its own alternative.");
  }
  for (const row of batch.fandoms) {
    references(batch.taxonomy.fandom, [row.draft.category], row.slug + " fandom category");
    references(batch.taxonomy.tags, row.draft.tags, row.slug + " tags");
    references(batch.resources, row.resources, row.slug + " resources");
    references(batch.creators, row.creators, row.slug + " creators");
    references(batch.packs, row.packs, row.slug + " packs");
    if (row.draft.aliases.some((alias) => normalizedCommunityName(alias) === row.slug)) throw new ContentPreparationError(row.slug + " repeats its slug as an alias.");
    if (row.slug === "gintama" && row.mode !== "preserve") throw new ContentPreparationError("Preserve the existing Gintama revision.");
  }
  const accountUrls: string[] = [];
  for (const row of batch.creators) {
    const result = validateCreatorReferences(row.profile);
    if (!result.payload || row.profile.accounts.filter(({ primary }) => primary).length !== 1) throw new ContentPreparationError(row.slug + " has invalid creator account references.");
    for (const account of result.payload.accounts) {
      if (account.observed !== row.evidence.checkedAt) throw new ContentPreparationError(row.slug + " has inconsistent account observation dates.");
      accountUrls.push(account.url!);
    }
    for (const kind of ["resource", "fandom", "archive"] as const) {
      references(records[kind], row.profile.links.filter((link) => link.kind === kind).map(({ slug }) => slug), row.slug + " " + kind + " links");
    }
  }
  requireUnique(accountUrls, "creator account URL");
  for (const row of batch.archive) {
    if (row.document.ratio || !row.document.sources.some(({ url, observed }) => canonical(url) === canonical(row.evidence.url) && observed === row.evidence.checkedAt)) {
      throw new ContentPreparationError(row.slug + " lacks matching Archive evidence.");
    }
  }
  for (const row of batch.packs) {
    references(batch.taxonomy.tags, row.draft.tags, row.slug + " tags");
    if (row.draft.fandom) references(batch.fandoms, [row.draft.fandom], row.slug + " fandom");
    for (const item of row.draft.items) references(records[item.kind], [item.slug], row.slug + " item");
  }
  return batch;
}

function requireUnique(values: readonly string[], label: string) {
  if (new Set(values).size !== values.length) throw new ContentPreparationError("Duplicate " + label + ".");
}

export function prepareFandomImport(batch: Preparation, slug: string) {
  const row = batch.fandoms.find((item) => item.slug === slug);
  if (!row || row.mode === "preserve" || row.evidence.status !== "verified") {
    throw new ContentPreparationError("Only a source-verified new fandom draft can be exported. Existing fandom revisions are preserved.");
  }
  const resources = batch.resources.filter((item) => row.resources.includes(item.slug) && item.evidence.status === "verified");
  if (resources.length > 5) throw new ContentPreparationError("Split this fandom into a first draft and separately reviewed resource proposals.");
  const manifest = {
    version: 1, fandom: { ...row.draft, slug },
    categories: batch.taxonomy.fandom.filter((term) => term.slug === row.draft.category),
    tags: batch.taxonomy.tags.filter((term) => row.draft.tags.includes(term.slug)).map((term) => ({ ...term, aliases: [] })),
    directoryCategories: batch.taxonomy.directory.filter((term) => resources.some((item) => item.category === term.slug)),
    resources: resources.map(preparedResource),
    archive: [], creators: [],
  };
  return parseContentManifest(JSON.stringify(manifest));
}

export function preparedResource(item: Preparation["resources"][number]) {
  return {
    schemaVersion: 1, slug: item.slug, title: item.title, canonicalUrl: canonical(item.url), description: item.description,
    categories: [item.category], claims: [{ type: "source", value: item.description, evidenceUrl: item.evidence.url,
      observedAt: item.evidence.checkedAt, status: "documented" }], alternatives: [],
  };
}

export type PublishedPreparationCatalog = {
  resources: { slug: string; url: string }[];
  fandoms: { slug: string }[];
  creators: { slug: string }[];
  archive: { slug: string }[];
  packs: { slug: string }[];
};

export function planContentPreparation(batch: Preparation, catalog?: PublishedPreparationCatalog) {
  const counts = Object.fromEntries(Object.entries({
    resources: batch.resources, fandoms: batch.fandoms, creators: batch.creators, archive: batch.archive,
  }).map(([key, rows]) => [key, {
    total: rows.length, verified: rows.filter((row) => row.evidence.status === "verified").length,
    unverified: rows.filter((row) => row.evidence.status === "unverified").map(({ slug }) => slug),
  }]));
  const states = batch.resources.map(({ slug, url }) => {
    const sameSlug = catalog?.resources.find((item) => item.slug === slug);
    const sameUrl = catalog?.resources.find((item) => canonical(item.url) === canonical(url));
    const state = sameSlug && sameSlug.slug === sameUrl?.slug ? "reuse" : sameSlug || sameUrl ? "review" : null;
    return { slug, existingSlug: sameSlug?.slug ?? sameUrl?.slug, state };
  }).filter(({ state }) => state);
  const published = {
    resource: catalog?.resources, fandom: catalog?.fandoms, creator: catalog?.creators, archive: catalog?.archive,
  };
  const unverified = {
    resource: new Set(counts.resources.unverified), fandom: new Set(counts.fandoms.unverified),
    creator: new Set(counts.creators.unverified), archive: new Set(counts.archive.unverified),
  };
  const packs = batch.packs.map(({ slug, draft }) => {
    const items = draft.fandom ? [...draft.items, { kind: "fandom" as const, slug: draft.fandom }] : draft.items;
    const pending = [...new Set(items.filter((item) => !published[item.kind]?.some((entry) => entry.slug === item.slug))
      .map((item) => item.kind + ":" + item.slug))];
    const sourceReview = [...new Set(items.filter((item) => unverified[item.kind].has(item.slug)).map((item) => item.kind + ":" + item.slug))];
    return { slug, state: catalog?.packs.some((pack) => pack.slug === slug) ? "review-existing" : "draft", pending, sourceReview };
  });
  return {
    basis: catalog ? "published-local-catalog" : "manifest-only",
    counts, preservedFandoms: batch.fandoms.filter(({ mode }) => mode === "preserve").map(({ slug }) => slug),
    existing: {
      resources: states,
      fandoms: batch.fandoms.filter((row) => catalog?.fandoms.some((entry) => entry.slug === row.slug)).map(({ slug }) => slug),
      creators: batch.creators.filter((row) => catalog?.creators.some((entry) => entry.slug === row.slug)).map(({ slug }) => slug),
      archive: batch.archive.filter((row) => catalog?.archive.some((entry) => entry.slug === row.slug)).map(({ slug }) => slug),
    },
    alternativesAwaitingPublication: batch.resources.flatMap((row) => row.alternatives
      .filter((item) => !published.resource?.some(({ slug }) => slug === item.slug))
      .map((item) => ({ resource: row.slug, target: item.slug }))),
    creatorLinksAwaitingPublication: batch.creators.reduce((count, row) => count +
      row.profile.links.filter((link) => !published[link.kind]?.some(({ slug }) => slug === link.slug)).length, 0),
    packs,
  };
}
