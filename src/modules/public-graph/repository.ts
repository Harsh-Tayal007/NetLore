import type { Pool } from "pg";
import { publicEditorialLinks } from "../public-relationships";
import { searchKinds } from "../search/input";
import { maxGraphBranches, type GraphKey, type PublicGraph } from "./model";

const overviewPerType = 4;
const neighborsPerBranch = 12;
const maxEdges = 72;

// Keep both endpoints on the live public projections. Spoiler links require a separate disclosure on fandom pages.
export async function loadPublicGraph(pool: Pick<Pool, "query">, branches: readonly GraphKey[]): Promise<PublicGraph> {
  const anchors = branches.slice(0, maxGraphBranches);
  const { rows: [result] } = await pool.query<PublicGraph>(`
    WITH records(kind,slug,title,description) AS NOT MATERIALIZED (
      SELECT 'fandom'::text,slug,title,left(summary,300) FROM public.fandom_catalog
      UNION ALL SELECT 'creator',slug,title,left(summary,300) FROM public.creator_catalog
      UNION ALL SELECT 'resource',slug,title,left(description,300) FROM public.directory_resource
      UNION ALL SELECT 'archive',slug,title,left(summary,300) FROM public.archive_catalog
      UNION ALL SELECT 'pack',slug,title,left(description,300) FROM public.starter_pack_catalog
    ), links(source_kind,source_slug,target_kind,target_slug,relation) AS NOT MATERIALIZED (
      ${publicEditorialLinks}
    ), requested AS (
      SELECT q.ord,r.* FROM unnest($1::text[],$2::text[]) WITH ORDINALITY q(kind,slug,ord)
      JOIN records r USING (kind,slug)
    ), roots AS (
      SELECT kind,slug,title,description FROM requested WHERE EXISTS (SELECT 1 FROM requested WHERE ord=1)
    ), overview AS (
      SELECT r.* FROM unnest($3::text[]) types(kind) CROSS JOIN LATERAL (
        SELECT * FROM records WHERE kind=types.kind ORDER BY slug LIMIT $4
      ) r WHERE cardinality($1::text[])=0
    ), neighbors AS (
      SELECT next.* FROM roots root CROSS JOIN LATERAL (
        SELECT r.* FROM records r WHERE (r.kind,r.slug) IN (
          SELECT target_kind,target_slug FROM links WHERE (source_kind,source_slug)=(root.kind,root.slug)
          UNION ALL SELECT source_kind,source_slug FROM links WHERE (target_kind,target_slug)=(root.kind,root.slug)
        ) ORDER BY r.kind,r.slug LIMIT $5
      ) next
    ), visible AS MATERIALIZED (
      SELECT * FROM overview UNION SELECT * FROM roots UNION SELECT * FROM neighbors
    ), edges AS (
      SELECT DISTINCT s.kind || ':' || s.slug AS source, t.kind || ':' || t.slug AS target, l.relation
      FROM links l JOIN visible s ON (s.kind,s.slug)=(l.source_kind,l.source_slug)
      JOIN visible t ON (t.kind,t.slug)=(l.target_kind,l.target_slug)
      ORDER BY source,target,relation LIMIT $6
    )
    SELECT coalesce((SELECT jsonb_agg(n ORDER BY n.kind,n.slug) FROM visible n),'[]') AS nodes,
      coalesce((SELECT jsonb_agg(e ORDER BY e.source,e.target,e.relation) FROM edges e),'[]') AS edges`,
    [anchors.map(({ kind }) => kind), anchors.map(({ slug }) => slug), searchKinds, overviewPerType, neighborsPerBranch, maxEdges]);
  return result;
}
