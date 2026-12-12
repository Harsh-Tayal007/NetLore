import { sql } from "kysely";
import type { AppDb } from "../../db/database";
import { readRecentDirectoryCursor, type DirectoryOrder } from "./input";
import type { Availability } from "./monitoring";

export type PublicCategory = { slug: string; name: string };
export type PublicResourceSummary = { id: string; slug: string; title: string; description: string; canonicalUrl: string; host: string };
export type PublicResource = PublicResourceSummary & {
  revision: number;
  communityScore: number;
  history: { revision: number; publishedAt: Date; summary: string }[];
  credits: { handle: string; displayName: string; revision: number; type: "submission" | "review" }[];
  categories: PublicCategory[];
  claims: { type: string; value: string; evidenceUrl: string; observedAt: string; status: "documented" | "uncertain" | "disputed" }[];
  alternatives: { slug: string; title: string; host: string; reason: string }[];
};
type DirectoryItem = PublicResourceSummary & {
  availability?: Availability; categories?: PublicCategory[]; score?: number; publishedAt?: string | null;
};
export type DirectoryPage = {
  items: DirectoryItem[]; nextCursor: string | null; categories: PublicCategory[]; categoryCounts?: Record<string, number>;
};

const resourceFields = ["r.id", "r.slug", "r.title", "r.description", "r.canonical_url as canonicalUrl", "r.host"] as const;
const pageSize = 25;

export function listDirectory(db: AppDb, filters: { query: string; after?: string; sort?: DirectoryOrder; decorate?: boolean }, slug?: string) {
  return db.transaction().setIsolationLevel("repeatable read").setAccessMode("read only").execute(async (tx) => {
    const category = slug
      ? await tx.selectFrom("directory_category").select(["id", "slug", "name"]).where("slug", "=", slug).executeTakeFirst()
      : undefined;
    if (slug && !category) return null;
    const { rows: [schema] } = await sql<{ monitoring: boolean; editorial: boolean }>`
      SELECT to_regclass('public.directory_health') IS NOT NULL AS monitoring,
        to_regclass('public.directory_history') IS NOT NULL AS editorial
    `.execute(tx);
    let query = tx.selectFrom("directory_resource as r").select(resourceFields)
      .$if(schema.monitoring, (listing) => listing
        .leftJoin("directory_health as h", (join) => join.onRef("h.resource_id", "=", "r.id").onRef("h.revision", "=", "r.revision"))
        .select(sql<Availability>`CASE WHEN h.stale THEN 'unknown' ELSE coalesce(h.state, 'unknown') END`.as("availability")));
    if (category) query = query.where(sql<boolean>`EXISTS (
      WITH RECURSIVE subtree(id) AS (
        SELECT ${category.id}::uuid UNION ALL
        SELECT c.id FROM directory_category c JOIN subtree s ON s.id = c.parent_id
      )
      SELECT 1 FROM directory_resource_category link JOIN subtree s ON s.id = link.category_id WHERE link.resource_id = r.id
    )`);
    if (filters.query) {
      const terms = sql`plainto_tsquery('pg_catalog.simple', ${filters.query})`;
      const literal = `%${filters.query.replace(/[\\%_]/g, "\\$&")}%`;
      query = query.where(sql<boolean>`(
        r.search_text @@ ${terms} OR lower(r.title) LIKE lower(${literal}) OR EXISTS (
          SELECT 1 FROM directory_claim c WHERE c.resource_id = r.id
            AND c.verification_state = 'documented' AND c.search_text @@ ${terms}
        )
      )`);
    }
    const recent = schema.editorial && filters.sort === "recent";
    const cursor = recent ? readRecentDirectoryCursor(filters.after) : undefined;
    const publishedOrder = sql<Date>`coalesce(publication.published_at, '-infinity'::timestamptz)`;
    const rows = recent
      ? await query.leftJoin("directory_history as publication", (join) =>
        join.onRef("publication.resource_id", "=", "r.id").onRef("publication.revision_no", "=", "r.revision"))
        .select(sql<string | null>`to_char(publication.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as("publishedAt"))
        .$if(!!cursor, (listing) => listing.where(sql<boolean>`(
          ${publishedOrder} < ${cursor!.at}::timestamptz OR
          (${publishedOrder} = ${cursor!.at}::timestamptz AND r.slug > ${cursor!.slug})
        )`))
        .orderBy(publishedOrder, "desc").orderBy("r.slug").limit(pageSize + 1).execute()
      : await query.$if(!!filters.after && filters.sort !== "recent", (listing) => listing.where("r.slug", ">", filters.after!))
        .orderBy("r.slug").limit(pageSize + 1).execute();
    let children = tx.selectFrom("directory_category").select(["slug", "name"]);
    children = category ? children.where("parent_id", "=", category.id) : children.where("parent_id", "is", null);
    const categories = await children.orderBy("name").orderBy("slug").limit(100).execute();
    const items: DirectoryItem[] = rows.slice(0, pageSize);
    const last = items.at(-1);
    const nextCursor = rows.length <= pageSize || !last ? null : recent ? `${last.publishedAt ?? "unknown"}~${last.slug}` : last.slug;
    const page: DirectoryPage = { items, nextCursor, categories };
    if (filters.decorate) {
      if (items.length) {
        const ids = items.map(({ id }) => id);
        const { rows: labels } = await sql<{ resource_id: string; slug: string; name: string }>`
          SELECT i.id AS resource_id, label.slug, label.name
          FROM unnest(${ids}::uuid[]) AS i(id)
          CROSS JOIN LATERAL (
            SELECT c.slug, c.name FROM directory_resource_category link
              JOIN directory_category c ON c.id = link.category_id
            WHERE link.resource_id = i.id ORDER BY c.slug LIMIT 4
          ) label
        `.execute(tx);
        const scores = schema.editorial ? await tx.selectFrom("directory_score").selectAll().where("resource_id", "in", ids).execute() : [];
        const scoreById = new Map(scores.map(({ resource_id, score }) => [resource_id, score]));
        const categoriesById = new Map<string, PublicCategory[]>();
        for (const { resource_id, slug, name } of labels) {
          const values = categoriesById.get(resource_id) ?? [];
          values.push({ slug, name });
          categoriesById.set(resource_id, values);
        }
        for (const item of items) {
          item.categories = categoriesById.get(item.id) ?? [];
          item.score = scoreById.get(item.id);
        }
      }
      if (categories.length) {
        const { rows: totals } = await sql<{ slug: string; count: number }>`
          WITH RECURSIVE branches(slug, id) AS (
            SELECT slug, id FROM directory_category WHERE slug = ANY(${categories.map(({ slug }) => slug)}::text[])
            UNION
            SELECT b.slug, c.id FROM branches b JOIN directory_category c ON c.parent_id = b.id
          )
          SELECT b.slug, count(DISTINCT link.resource_id)::int AS count
          FROM branches b JOIN directory_resource_category link ON link.category_id = b.id GROUP BY b.slug
        `.execute(tx);
        page.categoryCounts = Object.fromEntries(totals.map(({ slug, count }) => [slug, count]));
      }
    }
    return { ...page, category: category && { slug: category.slug, name: category.name } };
  });
}

export function readPublicResource(db: AppDb, slug: string): Promise<PublicResource | null> {
  return db.transaction().setIsolationLevel("repeatable read").setAccessMode("read only").execute(async (tx) => {
    const resource = await tx.selectFrom("directory_resource as r").select([...resourceFields, "r.revision"]).where("r.slug", "=", slug).executeTakeFirst();
    if (!resource) return null;
    const categories = await tx.selectFrom("directory_resource_category as link").innerJoin("directory_category as c", "c.id", "link.category_id")
      .select(["c.slug", "c.name"]).where("link.resource_id", "=", resource.id).orderBy("c.slug").limit(12).execute();
    const claims = await tx.selectFrom("directory_claim").select(["claim_type as type", "value", "evidence_url as evidenceUrl", "verification_state as status",
      sql<string>`to_char(observed_at, 'YYYY-MM-DD')`.as("observedAt"),
    ]).where("resource_id", "=", resource.id).orderBy("observed_at", "desc").orderBy("claim_type").orderBy("value").limit(16).execute();
    const alternatives = await tx.selectFrom("directory_alternative").select(["slug", "title", "host", "reason"])
      .where("resource_id", "=", resource.id).orderBy("slug").limit(12).execute();
    const { score } = await tx.selectFrom("directory_score").select("score").where("resource_id", "=", resource.id).executeTakeFirstOrThrow();
    const history = await tx.selectFrom("directory_history").select(["revision_no as revision", "published_at as publishedAt", "summary"])
      .where("resource_id", "=", resource.id).orderBy("revision_no", "desc").limit(25).execute();
    const credits = await tx.selectFrom("contributor_credit").where("resource_id","=",resource.id)
      .select(["handle","display_name as displayName","revision_no as revision","credit_type as type"])
      .orderBy("revision_no","desc").orderBy("credit_type").orderBy("handle").limit(25).execute();
    return { ...resource, categories, claims, alternatives, communityScore: score, history, credits };
  });
}

export async function listDirectoryPaths(db: AppDb) {
  const { rows } = await sql<{ kind: "resources" | "categories" | "u"; slug: string }>`
    SELECT 'resources' AS kind, slug FROM directory_resource
    UNION ALL SELECT 'categories' AS kind, slug FROM directory_category
    UNION ALL SELECT 'u' AS kind, handle AS slug FROM contributor_profile
    ORDER BY kind, slug LIMIT 49000`.execute(db);
  return rows.map(({ kind, slug }) => `/${kind}/${slug}`);
}
