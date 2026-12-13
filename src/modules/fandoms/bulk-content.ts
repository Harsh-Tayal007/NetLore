import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { PublicResource } from "../directory/repository";
import { normalizedCommunityName } from "../community-names";
import { validateCreatorReferences } from "../creators/input";
import { creatorStaff, changeCreator, type CreatorDraft } from "../creators/repository";
import { directoryUrl } from "../directory/input";
import { snapshotInput } from "../editorial/input";
import { editorialQueue, reviewDetail, type ReviewRow } from "../editorial/repository";
import { directoryState, requestKey } from "./content-import";
import { preparedResource, type Preparation } from "./content-preparation";
import { dependencyBatchLimit } from "./dependency-import";
import { fandomStaff, mutateFandom } from "./repository";

export const bulkModules = ["taxonomy", "resources", "fandoms", "archive", "creators", "packs", "associations", "alternatives"] as const;
export type BulkModule = typeof bulkModules[number];
export const bulkSelections = ["all", "foundation", "dependencies", ...bulkModules] as const;
export type BulkSelection = typeof bulkSelections[number];
type State = "ready" | "created" | "draft" | "published" | "reused" | "pending" | "skipped" | "conflict";
type Row = {
  id: string; module: BulkModule; slug: string; title: string; state: State; detail?: string; source?: string;
  sourceStatus?: "verified" | "unverified"; href?: string;
  association?: { fandom: string; resource: string };
};
type Work = Omit<Row, "state" | "detail"> & { run: () => Promise<Pick<Row, "state" | "detail" | "href" | "association">> };
type Term = Preparation["taxonomy"]["directory"][number];
type Options = { selection: BulkSelection | "eligible-dependencies"; apply?: boolean; limit?: number; query?: string; offset?: number;
  staffBatch?: string; ids?: readonly string[] };

const key = (kind: string, slug: string) => kind + ":" + slug;
const same = (a: string, b: string) => normalizedCommunityName(a) === normalizedCommunityName(b);
const outcome = (result: string): Pick<Row, "state" | "detail"> => result === "ok" || result === "saved" || result === "created"
  ? { state: "created" } : result === "unchanged" ? { state: "reused" }
    : result === "rate_limited" ? { state: "pending", detail: "Existing editorial submission limit. Resume after the window resets." }
      : { state: "conflict", detail: "Editorial operation returned " + result + "." };
const existing = (state: string): Pick<Row, "state" | "detail"> => {
  if (state === "published") return { state: "published" };
  if (state === "draft" || state === "pending") return { state: "draft" };
  return { state: "conflict", detail: "Existing record preserved (" + state + ")." };
};

export function bulkBatchId(batch: Preparation) {
  return "initial-" + createHash("sha256").update(JSON.stringify(batch)).digest("hex").slice(0, 12);
}

function selects(selection: BulkSelection, module: BulkModule) {
  if (selection === "all") return true;
  if (selection === "foundation") return bulkModules.slice(0, 4).includes(module);
  if (selection === "dependencies") return bulkModules.slice(4).includes(module);
  return selection === module;
}

function prerequisiteResources(batch: Preparation) {
  const slugs = new Set(batch.fandoms.filter(({ mode }) => mode !== "preserve").flatMap(({ resources }) => resources));
  for (const source of [...batch.creators.flatMap(({ profile }) => profile.links), ...batch.packs.flatMap(({ draft }) => draft.items)]) {
    if (source.kind === "resource") slugs.add(source.slug);
  }
  for (const row of batch.resources) if (row.alternatives.length) {
    slugs.add(row.slug);
    for (const link of row.alternatives) slugs.add(link.slug);
  }
  return slugs;
}

export async function runBulkContent(pool: Pool, session: string, batch: Preparation, options: Options) {
  const db = await pool.connect();
  try {
    await db.query(options.apply ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    if (options.apply) await db.query("SELECT pg_advisory_xact_lock(1432678297, 243940)");
    const { rows: [actor] } = await db.query<{ staff_role: string }>("SELECT staff_role FROM public.platform_context($1)", [session]);
    if (!actor || !["owner", "admin"].includes(actor.staff_role)) throw new Error("A current owner or administrator session is required.");
    const batchId = bulkBatchId(batch);
    const selection = options.selection === "eligible-dependencies" ? "dependencies" : options.selection;
    const prerequisites = options.selection === "eligible-dependencies" ? prerequisiteResources(batch) : undefined;
    const ids = options.ids ? new Set(options.ids) : undefined;
    if (ids && (!prerequisites || !options.apply || !ids.size || ids.size > dependencyBatchLimit || options.limit !== ids.size) ||
      prerequisites && options.apply && (!options.staffBatch || !ids)) {
      throw new Error("Select a bounded set of dependency rows from the current manifest.");
    }
    let ticket: string | undefined;
    if (options.staffBatch !== undefined) {
      if (!options.apply || options.staffBatch !== batchId || !Number.isInteger(options.limit) ||
        options.limit! < 1 || options.limit! > dependencyBatchLimit || options.offset || options.query) {
        throw new Error("Select the current manifest batch and a limit from 1 to 50.");
      }
      const { rows: [approval] } = await db.query<{ ticket: string | null }>(
        "SELECT public.begin_staff_content_import($1,$2,$3,$4) AS ticket",
        [session, batchId, selection, options.limit]);
      if (!approval.ticket) throw new Error("Staff import batch limit reached or authorization changed.");
      ticket = approval.ticket;
    }
    const works = await bulkWork(db, session, batch, options.apply ?? false, options.limit ?? Number.MAX_SAFE_INTEGER, ticket);
    const query = normalizedCommunityName(options.query ?? "");
    const selected = works.filter((row) => (!ids || ids.has(row.id)) &&
      (selects(selection, row.module) || row.module === "resources" && prerequisites?.has(row.slug))
      && (!query || normalizedCommunityName(row.title + " " + row.slug).includes(query)));
    const offset = options.offset ?? 0;
    const rows: Row[] = [];
    for (const { run, ...row } of selected.slice(offset, offset + (options.apply ? selected.length : options.limit ?? selected.length))) {
      rows.push({ ...row, ...await run() });
    }
    await db.query(options.apply ? "COMMIT" : "ROLLBACK");
    const counts = { ready: 0, created: 0, draft: 0, published: 0, reused: 0, pending: 0, skipped: 0, conflict: 0 };
    for (const row of rows) counts[row.state]++;
    return { batch: batchId, counts, total: selected.length, rows };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { db.release(); }
}

async function bulkWork(db: PoolClient, session: string, batch: Preparation, apply: boolean, limit: number, ticket?: string) {
  const { rows: catalog } = await db.query<{ kind: string; slug: string; url: string | null }>(`
    SELECT 'resource' AS kind, slug, canonical_url AS url FROM public.directory_resource
      WHERE slug=ANY($1::text[]) OR canonical_url=ANY($2::text[])
    UNION ALL SELECT 'fandom',slug,NULL FROM public.fandom_catalog WHERE slug=ANY($3::text[])
    UNION ALL SELECT 'creator',slug,NULL FROM public.creator_catalog WHERE slug=ANY($4::text[])
    UNION ALL SELECT 'archive',slug,NULL FROM public.archive_catalog WHERE slug=ANY($5::text[])
    UNION ALL SELECT 'pack',slug,NULL FROM public.starter_pack_catalog WHERE slug=ANY($6::text[])`,
    [batch.resources.map(({ slug }) => slug), batch.resources.map(({ url }) => directoryUrl(url)?.href),
      batch.fandoms.map(({ slug }) => slug), batch.creators.map(({ slug }) => slug),
      batch.archive.map(({ slug }) => slug), batch.packs.map(({ slug }) => slug)]);
  const published = new Set(catalog.map(({ kind, slug }) => key(kind, slug)));
  const urls = new Map(catalog.filter((row) => row.kind === "resource").map((row) => [row.url, row.slug]));
  const mapped = (kind: string, slug: string) => kind === "resource"
    ? urls.get(directoryUrl(batch.resources.find((row) => row.slug === slug)?.url ?? "")?.href ?? "") ?? slug : slug;
  const missing = (refs: { kind: string; slug: string }[]) => refs.filter(({ kind, slug }) => !published.has(key(kind, mapped(kind, slug))));
  const waiting = (refs: { kind: string; slug: string }[]) => ({ state: "pending" as const, detail: refs.map(({ kind, slug }) => key(kind, slug)).join(", ") });
  const taxonomy = await fandomStaff(db, session, null, null, false);
  if (!taxonomy) throw new Error("Editorial taxonomy could not be loaded.");
  const newTerms = { directory: new Set<string>(), fandom: new Set<string>(), tags: new Set<string>() };
  let created = 0;
  const queueCache = new Map<string, Promise<{ rows: ReviewRow[]; complete: boolean }>>();
  async function loadQueue(state: string) {
    const rows: ReviewRow[] = [];
    for (let page = 0; page < 16; page++) {
      const result = await editorialQueue(db, session, "reviews", state, rows.at(-1)?.id ?? null);
      if (!result) throw new Error("Editorial review queue could not be loaded.");
      rows.push(...result.slice(0, 25));
      if (result.length <= 25) return { rows, complete: true };
    }
    return { rows, complete: false };
  }
  async function findReview(state: string, title: string, slug: string, base: number | null, url: string) {
    let queue = queueCache.get(state);
    if (!queue) {
      queue = loadQueue(state);
      queueCache.set(state, queue);
    }
    const { rows, complete } = await queue;
    for (const row of rows.filter((item) => item.title === title)) {
      const item = await reviewDetail(db, session, row.id);
      if (item && item.payload.slug === slug && item.baseRevision === base && item.payload.canonicalUrl === url) {
        return { href: "/admin/reviews/" + row.id, complete };
      }
    }
    return { href: undefined, complete };
  }
  async function change(write: () => Promise<string>): Promise<Pick<Row, "state" | "detail">> {
    if (!apply) return { state: "ready" };
    if (created >= limit) return { state: "pending", detail: "Batch limit reached. Run the same selection again." };
    const res = outcome(await write());
    if (res.state === "created") created++;
    return res;
  }
  async function result(sql: string, values: unknown[]) {
    return (await db.query<{ result: string }>(sql, values)).rows[0].result;
  }
  const submitResource = (target: string | null, base: number | null, id: string, snapshot: unknown) => ticket
    ? result("SELECT public.staff_editorial_submit($1,$2,$3,$4,$5,$6) AS result", [session, ticket, target, base, id, snapshot])
    : result("SELECT public.editorial_submit($1,$2,$3,$4,$5,NULL) AS result", [session, target, base, id, snapshot]);
  const works: Work[] = [];
  const entry = (module: BulkModule, slug: string, title: string, run: Work["run"], {
    href, evidence, taxonomyGroup,
  }: { href?: string; evidence?: Preparation["resources"][number]["evidence"]; taxonomyGroup?: keyof Preparation["taxonomy"] } = {}) => works.push({
      id: taxonomyGroup ? `${module}/${taxonomyGroup}/${slug}` : `${module}/${slug}`,
      module, slug, title, href, source: evidence?.url, sourceStatus: evidence?.status,
      run: evidence?.status === "unverified" ? async () => ({ state: "skipped", detail: "Editorial source review is pending." }) : run,
    });
  for (const term of batch.taxonomy.directory) entry("taxonomy", term.slug, term.name, async () => {
    const match = await directoryState(db, session, "category", term.slug, term.name);
    if (match.state === "existing") { newTerms.directory.add(term.slug); return { state: "reused" }; }
    if (match.state !== "missing") return outcome(match.state);
    const status = await change(async () => (await directoryState(db, session, "category", term.slug, term.name, true)).state);
    if (status.state === "created" || status.state === "ready") newTerms.directory.add(term.slug);
    return status;
  }, { taxonomyGroup: "directory" });
  for (const [group, terms, current, operation] of [
    ["fandom", batch.taxonomy.fandom, taxonomy.categories, "category"], ["tags", batch.taxonomy.tags, taxonomy.tags, "tag"],
  ] as const) {
    for (const term of terms) entry("taxonomy", term.slug, term.name, async () => {
      if (current.some((t: Term) => t.slug === term.slug && same(t.name, term.name))) {
        newTerms[group].add(term.slug); return { state: "reused" };
      }
      if (current.some((t: Term) => t.slug === term.slug || same(t.name, term.name))) return { state: "conflict", detail: "Taxonomy slug or label already reserved." };
      const status = await change(() => mutateFandom(db, session, { operation, slug: term.slug, expected: null, payload: { name: term.name } }));
      if (status.state === "created" || status.state === "ready") newTerms[group].add(term.slug);
      return status;
    }, { taxonomyGroup: group });
  }
  for (const row of batch.resources) entry("resources", row.slug, row.title, async () => {
    const snapshot = snapshotInput.parse(preparedResource(row));
    const found = await directoryState(db, session, "resource", row.slug, snapshot.canonicalUrl);
    if (found.state === "pending") {
      const review = await findReview("pending", row.title, found.slug ?? row.slug, null, snapshot.canonicalUrl);
      return { state: "draft", href: review.href ?? "/admin/reviews" };
    }
    if (found.state !== "missing") return existing(found.state);
    const rejected = await findReview("rejected", row.title, row.slug, null, snapshot.canonicalUrl);
    if (rejected.href) return { state: "conflict", detail: "A previous proposal was rejected. Review the decision before revising.", href: rejected.href };
    if (!rejected.complete) return { state: "pending", detail: "Review history exceeds the import lookup limit." };
    if (!newTerms.directory.has(row.category)) {
      const term = batch.taxonomy.directory.find(({ slug }) => slug === row.category)!;
      if ((await directoryState(db, session, "category", term.slug, term.name)).state !== "existing") {
        return { state: "pending", detail: "Directory category " + row.category };
      }
    }
    return change(() => submitResource(null, null, requestKey("resource", row.slug), snapshot));
  }, { href: "/admin/reviews", evidence: row.evidence });
  for (const row of batch.fandoms) entry("fandoms", row.slug, row.draft.title, async () => {
    const found = await fandomStaff(db, session, row.slug, null, false);
    if (row.mode === "preserve") return found ? { ...existing(found.state), detail: "Existing fandom preserved." }
      : { state: "pending", detail: "This fandom is designated for reuse and is absent." };
    if (found) return same(found.title, row.draft.title) ? existing(found.state) : { state: "conflict", detail: "An existing fandom uses this slug." };
    const scopes = newTerms.fandom.has(row.draft.category) || taxonomy.categories.some(({ slug }) => slug === row.draft.category);
    const tags = row.draft.tags.every((tag) => newTerms.tags.has(tag) || taxonomy.tags.some(({ slug }) => slug === tag));
    if (!scopes || !tags) return { state: "pending", detail: "Prepare fandom category and tags first." };
    return change(() => mutateFandom(db, session, { operation: "create", slug: row.slug, expected: null, payload: row.draft }));
  }, { href: "/admin/fandoms/" + row.slug, evidence: row.evidence });
  for (const row of batch.archive) entry("archive", row.slug, row.document.title, async () => {
    const { rows: [staff] } = await db.query<{ data: { kind: string; state: string; revisions: { title: string }[] } | null }>(
      "SELECT public.archive_staff($1,$2,NULL,NULL) AS data", [session, row.slug]);
    if (staff.data) return staff.data.kind === row.kind && staff.data.revisions.some(({ title }) => same(title, row.document.title))
      ? existing(staff.data.state) : { state: "conflict", detail: "An existing Archive entry uses this slug." };
    return change(() => result("SELECT public.propose_archive($1,$2,$3,true,NULL,$4,$5) AS result",
      [session, row.slug, row.kind, requestKey("archive", row.slug), row.document]));
  }, { href: "/admin/archive/" + row.slug, evidence: row.evidence });
  for (const row of batch.creators) entry("creators", row.slug, row.profile.title, async () => {
    const found = await creatorStaff<CreatorDraft>(db, session, row.slug);
    const profile = validateCreatorReferences(row.profile).payload!;
    if (found) return found.accounts.some(({ url }) => profile.accounts.some((a) => a.url === url)) ? existing(found.state)
      : { state: "conflict", detail: "An existing Creator uses this slug." };
    const pending = missing(row.profile.links);
    if (pending.length) return waiting(pending);
    const payload = { ...profile, links: row.profile.links.map((link) => ({ ...link, slug: mapped(link.kind, link.slug) })) };
    return change(() => changeCreator(db, session, "create", row.slug, null, payload));
  }, { href: "/admin/creators/" + row.slug, evidence: row.evidence });
  for (const row of batch.packs) entry("packs", row.slug, row.draft.title, async () => {
    const { rows: [staff] } = await db.query<{ data: { title: string; state: string } | null }>(
      "SELECT public.starter_pack_staff($1,$2,NULL) AS data", [session, row.slug]);
    if (staff.data) return same(staff.data.title, row.draft.title) ? existing(staff.data.state)
      : { state: "conflict", detail: "An existing Starter Pack uses this slug." };
    const pending = missing([...row.draft.items, ...(row.draft.fandom ? [{ kind: "fandom", slug: row.draft.fandom }] : [])]);
    if (pending.length) return waiting(pending);
    if (!row.draft.tags.every((tag) => newTerms.tags.has(tag) || taxonomy.tags.some(({ slug }) => slug === tag))) {
      return { state: "pending", detail: "Prepare Starter Pack tags first." };
    }
    const draft = { ...row.draft, items: row.draft.items.map((item) => ({ ...item, slug: mapped(item.kind, item.slug) })) };
    return change(() => result("SELECT public.starter_pack_mutate($1,'create',$2,NULL,$3) AS result", [session, row.slug, draft]));
  }, { href: "/admin/starter-packs/" + row.slug });
  for (const row of batch.fandoms.filter(({ mode }) => mode !== "preserve")) {
    for (const slug of row.resources) entry("associations", row.slug + ":" + slug,
      row.draft.title + " · " + (batch.resources.find((resource) => resource.slug === slug)?.title ?? slug), async () => {
      const pending = missing([{ kind: "fandom", slug: row.slug }, { kind: "resource", slug }]);
      if (pending.length) return waiting(pending);
      const found = await fandomStaff(db, session, row.slug, null, false);
      const reference = mapped("resource", slug);
      if (!found) return { state: "conflict", detail: "The published fandom no longer resolves." };
      const link = found.links.find((link) => link.kind === "resource" && link.slug === reference);
      if (link) return link.approved ? { state: "reused" }
        : { state: "draft", association: { fandom: row.slug, resource: reference },
          detail: "Review this proposed link in Content Studio or the fandom editor." };
      return change(() => mutateFandom(db, session, { operation: "propose", slug: row.slug, expected: found.head,
        payload: { kind: "resource", reference, spoiler: false } }));
    }, { href: "/admin/fandoms/" + row.slug, evidence: batch.resources.find((r) => r.slug === slug)?.evidence });
  }
  for (const row of batch.resources.filter(({ alternatives }) => alternatives.length)) entry("alternatives", row.slug, row.title, async () => {
    const pending = missing([row, ...row.alternatives].map(({ slug }) => ({ kind: "resource", slug })));
    if (pending.length) return waiting(pending);
    const slug = mapped("resource", row.slug);
    const { rows: [record] } = await db.query<Pick<PublicResource, "id" | "slug" | "revision" | "title" | "description" | "canonicalUrl" | "claims"> & {
      categories: string[]; alternatives: string[];
    }>(`
      SELECT id,slug,revision,title,description,canonical_url AS "canonicalUrl",
        ARRAY(SELECT c.slug FROM public.directory_resource_category l JOIN public.directory_category c ON c.id=l.category_id
              WHERE l.resource_id=r.id ORDER BY c.slug) AS categories,
        ARRAY(SELECT slug FROM public.directory_alternative a WHERE a.resource_id=r.id) AS alternatives,
        ARRAY(SELECT jsonb_build_object('type',claim_type,'value',value,'status',verification_state,
              'evidenceUrl',evidence_url,'observedAt',to_char(observed_at,'YYYY-MM-DD'))
              FROM public.directory_claim v WHERE v.resource_id=r.id) AS claims
      FROM public.directory_resource r WHERE slug=$1`, [slug]);
    if (!record) return { state: "pending", detail: "Source publication is unavailable." };
    const links = row.alternatives.map((alt) => ({ ...alt, slug: mapped("resource", alt.slug) }));
    if (links.every((link) => record.alternatives.includes(link.slug))) return { state: "reused" };
    const base = snapshotInput.parse(preparedResource(row));
    if (record.revision !== 1 || record.slug !== row.slug || record.title !== base.title || record.description !== base.description
      || record.canonicalUrl !== base.canonicalUrl || record.alternatives.length || record.claims.length !== 1
      || record.categories.join() !== base.categories.join()
      || !record.claims.some((claim) => Object.entries(base.claims[0]).every(([field, value]) => claim[field as keyof typeof claim] === value))) {
      return { state: "pending", detail: "Use the revision editor to preserve this Resource’s current claims and links.", href: "/admin/resources/" + slug };
    }
    const payload = { ...base, alternatives: links };
    const pendingReview = await findReview("pending", row.title, slug, record.revision, base.canonicalUrl);
    if (pendingReview.href) return { state: "draft", detail: "Review the existing revision proposal first.", href: pendingReview.href };
    const rejected = await findReview("rejected", row.title, slug, record.revision, base.canonicalUrl);
    if (rejected.href) return { state: "conflict", detail: "Review the previously rejected revision before resubmitting.", href: rejected.href };
    if (!pendingReview.complete || !rejected.complete) return { state: "pending", detail: "Review history exceeds the import lookup limit." };
    return change(() => submitResource(record.id, record.revision, requestKey("alternatives", slug), payload));
  }, { href: "/admin/reviews", evidence: row.evidence });
  return works;
}
