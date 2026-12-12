import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { archiveDocument, archiveKind } from "../archive/input";
import { communityName, communityNames, normalizedCommunityName } from "../community-names";
import { creatorInput, validateCreatorReferences } from "../creators/input";
import { changeCreator, creatorStaff, type CreatorDraft } from "../creators/repository";
import { directorySlug } from "../directory/input";
import { snapshotInput } from "../editorial/input";
import { fandomEditInput, fandomSlug } from "./input";
import { fandomStaff, mutateFandom } from "./repository";

const taxonomy = z.strictObject({ slug: directorySlug, name: communityName(60) });
const tag = taxonomy.extend({ aliases: communityNames(60, 8).default([]) });
const manifestInput = z.strictObject({
  version: z.literal(1),
  fandom: fandomEditInput.extend({ slug: fandomSlug }).strict(),
  categories: z.array(taxonomy).max(32),
  tags: z.array(tag).max(64),
  directoryCategories: z.array(taxonomy).max(8),
  resources: z.array(snapshotInput).max(5),
  archive: z.array(z.strictObject({ slug: directorySlug, kind: archiveKind.exclude(["ratio"]), document: archiveDocument, spoiler: z.boolean() })).max(12),
  creators: z.array(z.strictObject({ slug: directorySlug, profile: creatorInput })).max(8),
});

type ContentManifest = z.infer<typeof manifestInput>;
type Queryable = Pick<Pool, "query">;
type Receipt = { kind: string; slug: string; status: "would_create" | "created" | "reused" | "pending" | "skipped" | "conflict"; detail?: string };
export class ContentImportError extends Error {
  constructor(message: string, public receipt: Receipt[] = []) { super(message); }
}

export function parseContentManifest(source: string, today = new Date().toISOString().slice(0, 10)) {
  if (Buffer.byteLength(source) > 256 * 1024) throw new ContentImportError("The manifest exceeds 256 KiB.");
  let input: unknown;
  try { input = JSON.parse(source); } catch { throw new ContentImportError("Provide a valid JSON manifest."); }
  const parsed = manifestInput.safeParse(input);
  if (!parsed.success) throw new ContentImportError("Check manifest field " + (parsed.error.issues[0]?.path.join(".") || "root") + ".");
  const manifest = parsed.data;
  if (manifest.fandom.aliases.some((name) => normalizedCommunityName(name) === manifest.fandom.slug))
    throw new ContentImportError("The permanent fandom slug is already searchable and needs no alias.");
  for (const group of [manifest.categories, manifest.tags, manifest.directoryCategories, manifest.resources, manifest.archive, manifest.creators]) {
    if (new Set(group.map(({ slug }) => slug)).size !== group.length) throw new ContentImportError("Record slugs must be unique within each manifest section.");
  }
  for (const group of [manifest.categories.map(({ name }) => name), manifest.directoryCategories.map(({ name }) => name),
    manifest.tags.flatMap(({ name, aliases }) => [name, ...aliases])]) {
    if (new Set(group.map(normalizedCommunityName)).size !== group.length) throw new ContentImportError("Canonical names and tag aliases must be unique within their taxonomy.");
  }
  if (new Set(manifest.resources.map(({ canonicalUrl }) => canonicalUrl)).size !== manifest.resources.length)
    throw new ContentImportError("Resource canonical URLs must be unique.");
  if (manifest.resources.some(({ categories, claims, alternatives }) =>
    new Set(categories).size !== categories.length || categories.some((slug) => !manifest.directoryCategories.some((term) => term.slug === slug)) ||
    alternatives.length > 0 || claims.some(({ observedAt }) => observedAt > today || observedAt.startsWith("0000"))))
    throw new ContentImportError("Declare distinct directory categories, valid claim dates, and add alternatives separately after publication.");
  if (manifest.archive.some(({ document }) => document.ratio || !document.sources.length || document.sources.some(({ observed }) => observed && observed > today)))
    throw new ContentImportError("Archive imports require references, valid observation dates, and regular editorial entries.");
  if (manifest.creators.some(({ profile }) => !validateCreatorReferences(profile).payload || profile.links.length || profile.accounts.filter(({ primary }) => primary).length !== 1))
    throw new ContentImportError("Creator drafts require validated HTTPS references and exactly one primary account. Add editorial links through the importer's fandom workflow.");
  return manifest;
}

export function requestKey(kind: string, slug: string) {
  const id = createHash("sha256").update("netlore-content-v1:" + kind + ":" + slug).digest("hex");
  return id.slice(0, 8) + "-" + id.slice(8, 12) + "-5" + id.slice(13, 16) + "-a" + id.slice(17, 20) + "-" + id.slice(20, 32);
}

export async function directoryState(db: Queryable, session: string, kind: "category" | "resource" | "tag_alias", slug: string, value: string, create = false) {
  const { rows: [row] } = await db.query<{ data: { state: string; slug?: string } }>(
    "SELECT public.fandom_import_directory($1,$2,$3,$4,$5) AS data", [session, kind, slug, value, create]);
  return row.data;
}

async function processManifest(db: PoolClient, session: string, manifest: ContentManifest, apply: boolean, receipt: Receipt[]) {
  const record = (kind: string, slug: string, status: Receipt["status"], detail?: string) => receipt.push({ kind, slug, status, ...(detail ? { detail } : {}) });
  const outcome = (kind: string, slug: string, actual: string, expected = "ok") => {
    if (actual === expected || actual === "unchanged") return record(kind, slug, actual === "unchanged" ? "reused" : "created");
    if (actual === "duplicate" || actual === "conflict") return record(kind, slug, "conflict", actual);
    throw new ContentImportError(kind + " " + slug + " was rejected (" + actual + ").", receipt);
  };
  const change = (operation: "category" | "tag" | "tag_alias" | "create" | "propose", slug: string, payload: Record<string, unknown>, expected: number | null = null) =>
    mutateFandom(db, session, { operation, slug, payload, expected });
  const { rows: [actor] } = await db.query<{ staff_role: string }>(
    "SELECT staff_role FROM public.platform_context($1)", [session]);
  if (!actor || !["owner", "admin"].includes(actor.staff_role))
    throw new ContentImportError("A signed-in owner or administrator is required.");

  const taxonomy = await fandomStaff(db, session, null, null, false);
  if (!taxonomy) throw new ContentImportError("Fandom staff data is unavailable.");
  for (const group of ["category", "tag"] as const) {
    const terms = group === "category" ? manifest.categories : manifest.tags;
    const existing = group === "category" ? taxonomy.categories : taxonomy.tags;
    for (const term of terms) {
      const sameSlug = existing.find(({ slug }) => slug === term.slug);
      const sameName = existing.find(({ name }) => normalizedCommunityName(name) === normalizedCommunityName(term.name));
      if (sameSlug && normalizedCommunityName(sameSlug.name) === normalizedCommunityName(term.name)) record(group, term.slug, "reused");
      else if (sameSlug || sameName) record(group, term.slug, "conflict", "Reserved taxonomy name or slug.");
      else if (apply) outcome(group, term.slug, await change(group, term.slug, { name: term.name }));
      else record(group, term.slug, "would_create");
    }
  }
  for (const { slug, aliases } of manifest.tags) for (const name of aliases) {
    if (receipt.some((row) => row.kind === "tag" && row.slug === slug && row.status === "conflict")) continue;
    const found = await directoryState(db, session, "tag_alias", slug, name);
    if (found.state === "conflict") record("tag_alias", slug, "conflict", name);
    else if (found.state === "existing") record("tag_alias", slug, "reused", name);
    else if (found.state === "missing" && !apply) record("tag_alias", slug, "would_create", name);
    else if (found.state === "missing") outcome("tag_alias", slug, await change("tag_alias", slug, { name }));
    else outcome("tag_alias", slug, found.state);
  }
  const { slug, ...fandom } = manifest.fandom;
  const existing = await fandomStaff(db, session, slug, null, false);
  const sameIdentity = !existing || normalizedCommunityName(existing.title) === normalizedCommunityName(fandom.title) ||
    fandom.aliases.map(normalizedCommunityName).includes(normalizedCommunityName(existing.title));
  if (existing) record("fandom", slug, sameIdentity ? "reused" : "conflict", "Existing revision " + existing.head + " preserved.");
  else if (receipt.some((row) => row.status === "conflict")) record("fandom", slug, "skipped", "Resolve taxonomy conflicts before creating the fandom.");
  else if (apply) outcome("fandom", slug, await change("create", slug, fandom));
  else record("fandom", slug, "would_create");
  if (receipt.some((row) => row.status === "conflict") && apply) throw new ContentImportError("Conflicting records prevented application. Changes were rolled back.", receipt);

  for (const term of manifest.directoryCategories) {
    const found = await directoryState(db, session, "category", term.slug, term.name, apply);
    if (found.state === "missing") record("directory_category", term.slug, "would_create");
    else if (found.state === "created") record("directory_category", term.slug, "created");
    else if (found.state === "existing") record("directory_category", term.slug, "reused");
    else outcome("directory_category", term.slug, found.state);
  }

  const head = existing?.head ?? 1;
  async function associate(kind: "resource" | "archive", ref: string, spoiler: boolean, visible: boolean) {
    if (!visible) return record(kind + "_association", ref, "pending", "Re-run after the target is published.");
    if (!sameIdentity) return record(kind + "_association", ref, "skipped", "Resolve the fandom slug conflict first.");
    if (existing?.links.some((link) => link.kind === kind && link.slug === ref)) return record(kind + "_association", ref, "reused");
    if (!apply) return record(kind + "_association", ref, "would_create");
    return outcome(kind + "_association", ref, await change("propose", slug, { kind, reference: ref, spoiler }, head));
  }
  for (const resource of manifest.resources) {
    const found = await directoryState(db, session, "resource", resource.slug, resource.canonicalUrl);
    if (found.state === "conflict") { record("resource", resource.slug, "conflict", "Slug or canonical URL is already reserved."); continue; }
    if (found.state === "missing") {
      if (apply) outcome("resource", resource.slug, (await db.query<{ result: string }>(
        "SELECT public.editorial_submit($1,NULL,NULL,$2,$3,NULL) AS result",
        [session, requestKey("resource", resource.slug), resource])).rows[0].result);
      else record("resource", resource.slug, "would_create");
    } else if (["published", "pending", "reserved"].includes(found.state)) record("resource", found.slug ?? resource.slug, "reused", found.state);
    else outcome("resource", resource.slug, found.state);
    await associate("resource", found.slug ?? resource.slug, false, found.state === "published");
  }
  for (const entry of manifest.archive) {
    const { rows: [row] } = await db.query<{ data: { kind: string; revisions: { title: string }[]; state: string } | null }>(
      "SELECT public.archive_staff($1,$2,NULL,NULL) AS data", [session, entry.slug]);
    if (row.data && (row.data.kind !== entry.kind || !row.data.revisions.some(({ title }) => normalizedCommunityName(title) === normalizedCommunityName(entry.document.title)))) {
      record("archive", entry.slug, "conflict", "Existing draft uses this slug.");
      continue;
    }
    if (row.data) record("archive", entry.slug, "reused", row.data.state);
    else if (apply) outcome("archive", entry.slug, (await db.query<{ result: string }>(
      "SELECT public.propose_archive($1,$2,$3,true,NULL,$4,$5) AS result",
      [session, entry.slug, entry.kind, requestKey("archive", entry.slug), entry.document])).rows[0].result, "saved");
    else record("archive", entry.slug, "would_create");
    await associate("archive", entry.slug, entry.spoiler, row.data?.state === "published");
  }
  for (const entry of manifest.creators) {
    const current = await creatorStaff<CreatorDraft>(db, session, entry.slug);
    const profile = validateCreatorReferences(entry.profile).payload!;
    if (current && !current.accounts.some(({ url }) => profile.accounts.some((account) => account.url === url))) {
      record("creator", entry.slug, "conflict", "Existing creator uses this slug.");
      continue;
    }
    const eligible = existing?.state === "published";
    if (current) record("creator", entry.slug, "reused", current.state);
    else if (apply) outcome("creator", entry.slug, await changeCreator(db, session, "create", entry.slug, null, {
      ...profile, links: eligible ? [{ kind: "fandom", slug }] : [],
    }));
    else record("creator", entry.slug, "would_create");
    if (!eligible || (current && !current.links.some((link) => link.kind === "fandom" && link.slug === slug)))
      record("creator_association", entry.slug, "pending", "Add the association in Creator management after the fandom is published.");
  }
}

export async function importFandomContent(pool: Pool, session: string, manifest: ContentManifest, apply = false): Promise<Receipt[]> {
  const db = await pool.connect();
  const receipt: Receipt[] = [];
  try {
    await db.query(apply ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await processManifest(db, session, manifest, apply, receipt);
    if (apply && receipt.some(({ status }) => status === "conflict"))
      throw new ContentImportError("Conflicting records prevented application. Changes were rolled back.", receipt);
    await db.query(apply ? "COMMIT" : "ROLLBACK");
    return receipt;
  } catch (error) {
    await db.query("ROLLBACK");
    if (error instanceof ContentImportError) throw error;
    throw new ContentImportError("The import could not complete. Review the manifest, schema, and session, then rerun the dry run.", receipt);
  } finally {
    db.release();
  }
}

