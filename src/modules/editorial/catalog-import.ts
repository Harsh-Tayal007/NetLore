import type { Pool } from "pg";
import { creatorStaff, changeCreator, type CreatorDraft } from "../creators/repository";
import { validateCreatorReferences } from "../creators/input";
import { normalizedCommunityName } from "../community-names";
import { directoryState, requestKey } from "../fandoms/content-import";
import { fandomStaff, mutateFandom } from "../fandoms/repository";
import { catalogDigest, type EditorialCatalog } from "./catalog-format";

type Receipt = { kind: string; slug: string; outcome: string };
type ImportOptions = { confirm?: string; limit: number };
const sameName = (a: string, b: string) => normalizedCommunityName(a) === normalizedCommunityName(b);

export async function transferEditorialCatalog(pool: Pool, session: string, catalog: EditorialCatalog, options: ImportOptions) {
  const digest = catalogDigest(catalog);
  const apply = options.confirm !== undefined;
  const { limit } = options;
  if (apply && options.confirm !== digest) throw new Error("Confirmation does not match the validated catalog digest.");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error("Use a batch size between 1 and 50.");
  const db = await pool.connect();
  const rows: Receipt[] = [];
  let writes = 0;
  let ticket: string | null = null;
  try {
    await db.query(apply ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const scalar = async <T>(sql: string, params: unknown[]) => (await db.query<{ value: T }>(sql, params)).rows[0]?.value;
    const role = await scalar<string>("SELECT staff_role AS value FROM public.platform_context($1)", [session]);
    if (role !== "owner" && role !== "admin") throw new Error("A current Owner or Admin session is required.");
    const record = (kind: string, slug: string, outcome: string) => { rows.push({ kind, slug, outcome }); };
    async function change(kind: string, slug: string, write: () => Promise<string>) {
      if (!apply) return record(kind, slug, "ready");
      if (writes >= limit) return record(kind, slug, "batch_limit");
      // Use the existing staff ticket for the hourly budget and serializing overlapping imports.
      ticket ??= await scalar<string | null>("SELECT public.begin_staff_content_import($1,$2,'all',$3) AS value",
        [session, "initial-" + digest.slice(0,12), limit]);
      if (!ticket) throw new Error("Staff import limit reached or authorization changed. This batch was rolled back.");
      writes++;
      const result = await write();
      record(kind, slug, ["ok", "saved", "created"].includes(result) ? kind.endsWith("category") || kind.startsWith("tag") ? "created" : "proposed" : result);
    }

    const categoryReady = new Set<string>();
    for (const { slug, name, parent } of catalog.directoryCategories) {
      const cat = (write: boolean) => scalar<string>("SELECT public.catalog_transfer_category($1,$2,$3,$4,$5) AS value",
        [session, slug, name, parent, write]);
      const state = await cat(false);
      if (state === "existing") { categoryReady.add(slug); record("directory_category", slug, "reused"); continue; }
      if ((state === "missing" || state === "waiting") && (!parent || categoryReady.has(parent))) {
        await change("directory_category", slug, () => cat(true));
        if (["created", "ready"].includes(rows.at(-1)!.outcome)) categoryReady.add(slug);
      } else record("directory_category", slug, state);
    }

    const taxonomy = await fandomStaff(db, session, null, null, false);
    if (!taxonomy) throw new Error("Fandom taxonomy is unavailable to this session.");
    const fandomCategories = new Set<string>();
    const tags = new Set<string>();
    function fandomChange(operation: "category" | "tag" | "tag_alias", slug: string, name: string) {
      return mutateFandom(db, session, { operation, slug, expected: null, payload: { name } });
    }
    for (const [group, terms, existing, ready] of [
      ["category", catalog.fandomCategories, taxonomy.categories, fandomCategories],
      ["tag", catalog.tags, taxonomy.tags, tags],
    ] as const) for (const { slug, name } of terms) {
      const kind = group === "tag" ? "tag" : "fandom_category";
      const found = existing.find((item) => item.slug === slug || sameName(item.name, name));
      if (found) {
        const same = found.slug === slug && sameName(found.name, name);
        if (same) ready.add(slug);
        record(kind, slug, same ? "reused" : "conflict");
      } else {
        await change(kind, slug, () => fandomChange(group, slug, name));
        if (["created", "ready"].includes(rows.at(-1)!.outcome)) ready.add(slug);
      }
    }
    for (const { slug, aliases } of catalog.tags) for (const alias of aliases) {
      const key = slug + "/" + alias;
      if (!tags.has(slug)) { record("tag_alias", key, "waiting_for_taxonomy"); continue; }
      const { state } = await directoryState(db, session, "tag_alias", slug, alias);
      if (state === "missing") await change("tag_alias", key, () => fandomChange("tag_alias", slug, alias));
      else record("tag_alias", key, state === "existing" ? "reused" : state);
    }

    const published = new Set<string>();
    const submit = (slug: string, payload: EditorialCatalog["resources"][number], target?: { id: string; revision: number }) =>
      scalar<string>("SELECT public.staff_editorial_submit($1,$2,$3,$4,$5,$6) AS value", [
        session, ticket, target?.id ?? null, target?.revision ?? null,
        requestKey("catalog/" + digest + "/" + (target?.revision ?? "new"), slug), payload,
      ]);
    for (const item of catalog.resources) {
      const { slug, canonicalUrl, categories } = item;
      const found = await directoryState(db, session, "resource", slug, canonicalUrl);
      if (found.state === "published" && found.slug === slug) published.add("resource:" + slug);
      if (found.state !== "missing") {
        record("resource", slug, found.slug !== slug ? "conflict" : found.state);
      } else if (categories.every((key) => categoryReady.has(key))) {
        await change("resource", slug, () => submit(slug, { ...item, alternatives: [] }));
      } else record("resource", slug, "waiting_for_taxonomy");
    }
    const fandoms = new Map<string, Awaited<ReturnType<typeof readFandom>>>();
    const readFandom = (slug: string) => fandomStaff(db, session, slug, null, false);
    for (const { slug, draft } of catalog.fandoms) {
      const found = await readFandom(slug);
      if (found && sameName(found.title, draft.title)) {
        fandoms.set(slug, found);
        if (found.state === "published") published.add("fandom:" + slug);
        record("fandom", slug, found.state);
      } else if (found) record("fandom", slug, "conflict");
      else if (!fandomCategories.has(draft.category) || !draft.tags.every((tag) => tags.has(tag))) record("fandom", slug, "waiting_for_taxonomy");
      else await change("fandom", slug, () => mutateFandom(db, session, { operation: "create", slug, expected: null, payload: draft }));
    }
    for (const { slug, kind, document } of catalog.archive) {
      const found = await scalar<{ state: string; kind: string; revisions: { title: string }[] } | null>(
        "SELECT public.archive_staff($1,$2,NULL,NULL) AS value", [session, slug]);
      if (found && found.kind === kind && found.revisions.some(({ title }) => sameName(title, document.title))) {
        if (found.state === "published") published.add("archive:" + slug);
        record("archive", slug, found.state);
      } else if (found) record("archive", slug, "conflict");
      else await change("archive", slug, () => scalar("SELECT public.propose_archive($1,$2,$3,true,NULL,$4,$5) AS value",
        [session, slug, kind, requestKey("catalog/archive/" + digest, slug), document]));
    }
    const available = ({ kind, slug }: { kind: string; slug: string }) => published.has(kind + ":" + slug);
    for (const { slug, draft } of catalog.creators) {
      const profile = validateCreatorReferences(draft).payload!;
      const found = await creatorStaff<CreatorDraft>(db, session, slug);
      if (found && found.accounts.some(({ url }) => profile.accounts.some((item) => item.url === url))) {
        if (found.state === "published") published.add("creator:" + slug);
        record("creator", slug, found.state);
      } else if (found) record("creator", slug, "conflict");
      else if (!draft.links.every(available)) record("creator", slug, "waiting_for_publication");
      else await change("creator", slug, () => changeCreator(db, session, "create", slug, null, profile));
    }
    for (const { slug, draft } of catalog.packs) {
      const found = await scalar<{ title: string; state: string } | null>("SELECT public.starter_pack_staff($1,$2,NULL) AS value",
        [session, slug]);
      if (found) record("pack", slug, sameName(found.title, draft.title) ? found.state : "conflict");
      else if (!draft.items.every(available) || (draft.fandom && !available({ kind: "fandom", slug: draft.fandom }))) {
        record("pack", slug, "waiting_for_publication");
      } else if (!draft.tags.every((tag) => tags.has(tag))) record("pack", slug, "waiting_for_taxonomy");
      else await change("pack", slug, () => scalar("SELECT public.starter_pack_mutate($1,'create',$2,NULL,$3) AS value", [session, slug, draft]));
    }
    for (const { slug, links } of catalog.fandoms) for (const link of links) {
      const key = slug + "/" + link.kind + "/" + link.slug;
      const fandom = fandoms.get(slug);
      if (!fandom || !published.has("fandom:" + slug) || !available(link)) record("association", key, "waiting_for_publication");
      else {
        const existing = fandom.links.find((item) => item.kind === link.kind && item.slug === link.slug);
        if (existing) record("association", key, existing.spoiler !== link.spoiler ? "conflict" : existing.approved ? "reused" : "pending");
        else await change("association", key, () => mutateFandom(db, session, { operation: "propose", slug, expected: fandom.head,
          payload: { kind: link.kind, reference: link.slug, spoiler: link.spoiler } }));
      }
    }
    for (const item of catalog.resources.filter(({ alternatives }) => alternatives.length)) {
      const { slug, alternatives } = item;
      if (![item, ...alternatives].every((row) => available({ kind: "resource", slug: row.slug }))) {
        record("alternatives", slug, "waiting_for_publication"); continue;
      }
      const { rows: [target] } = await db.query<{ id: string; revision: number; record: unknown }>(`
        SELECT r.id, r.revision, jsonb_build_object('title',r.title,'description',r.description,
          'categories',ARRAY(SELECT c.slug FROM public.directory_resource_category l JOIN public.directory_category c ON c.id=l.category_id
            WHERE l.resource_id=r.id ORDER BY c.slug),
          'claims',ARRAY(SELECT jsonb_build_object('type',claim_type,'value',value,'evidenceUrl',evidence_url,
            'observedAt',observed_at,'status',verification_state) FROM public.directory_claim c WHERE c.resource_id=r.id
            ORDER BY claim_type,evidence_url,observed_at,value,verification_state),
          'alternatives',ARRAY(SELECT jsonb_build_object('slug',slug,'reason',reason) FROM public.directory_alternative a
            WHERE a.resource_id=r.id ORDER BY slug)) AS record FROM public.directory_resource r WHERE slug=$1`, [slug]);
      const base = { title: item.title, description: item.description, categories: item.categories, claims: item.claims };
      const existing = target?.record as typeof base & { alternatives: typeof alternatives } | undefined;
      const equivalent = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
      const { alternatives: current = [], ...fields } = existing ?? {};
      if (alternatives.every((row) => current.some(({ slug, reason }) => row.slug === slug && row.reason === reason))) {
        record("alternatives", slug, "reused");
      } else if (!target || !(await scalar<boolean>("SELECT $1::jsonb = $2::jsonb AS value", [fields, base]))
        || current.some((row) => alternatives.some((incoming) => row.slug === incoming.slug && !equivalent(row, incoming) && row.reason !== incoming.reason))) {
        record("alternatives", slug, "manual_revision");
      } else {
        const merged = [...current, ...alternatives.filter((row) => !current.some((other) => other.slug === row.slug))];
        if (merged.length > 12) record("alternatives", slug, "manual_revision");
        else await change("alternatives", slug, () => submit(slug, { ...item, alternatives: merged }, target));
      }
    }
    await db.query(apply ? "COMMIT" : "ROLLBACK");
    return { digest, mode: apply ? "applied" : "plan", rows };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { db.release(); }
}
