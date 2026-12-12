import type { Pool } from "pg";
import { sql } from "kysely";
import type { ShareKey, ShareKind, ShareRecord } from "./model";
import type { AppDb } from "../../db/database";

const records = {
  resource: `SELECT r.slug AS key,r.title,r.description,
    coalesce((SELECT c.name FROM public.directory_resource_category j JOIN public.directory_category c ON c.id=j.category_id
      WHERE j.resource_id=r.id ORDER BY c.name,c.slug LIMIT 1),'Resource') AS category FROM public.directory_resource r`,
  archive: `SELECT slug AS key,title,summary AS description,CASE kind WHEN 'iconic' THEN 'Notable post' ELSE initcap(kind) END AS category FROM public.archive_catalog`,
  fandom: `SELECT slug AS key,title,summary AS description,category_name AS category FROM public.fandom_catalog`,
  creator: `SELECT slug AS key,title,summary AS description,coalesce(initcap(replace(classifications[1],'-',' ')),'Creator') AS category FROM public.creator_catalog`,
  pack: `SELECT slug AS key,title,description,coalesce(fandom_title,'Curated collection') AS category FROM public.starter_pack_catalog`,
  lost: `SELECT id::text AS key,title,description,CASE kind WHEN 'website' THEN 'Missing website' WHEN 'post' THEN 'Deleted post'
    WHEN 'service' THEN 'Discontinued service' ELSE 'Relocated resource' END AS category FROM public.lost_catalog`,
} satisfies Record<ShareKind,string>;

export const publishedShares = Object.entries(records).map(([kind, query]) =>
  `SELECT '${kind}'::text AS kind,p.key,p.title FROM (${query}) p`).join(" UNION ALL ");

export async function readPublishedShare(pool: Pick<Pool,"query">, target: ShareKey): Promise<ShareRecord | null> {
  const { rows: [row] } = await pool.query<Omit<ShareRecord,"kind">>(`SELECT key,title,left(description,360) AS description,category
    FROM (${records[target.kind]}) p WHERE key=$1`,[target.key]);
  return row ? { kind:target.kind,...row } : null;
}

export async function shareableCollectionRecords(db: AppDb, owner: string, collection: string, origin: string, limit: number) {
  const { rows } = await sql<ShareKey & { title: string }>`
    WITH links AS MATERIALIZED (
      SELECT DISTINCT split_part(u.normalized_url,'#',1) AS url
      FROM public.collection_item i JOIN public.bookmark b ON (b.owner_id,b.id)=(i.owner_id,i.bookmark_id)
      JOIN public.private_url u ON (u.owner_id,u.id)=(b.owner_id,b.private_url_id)
      WHERE i.owner_id=${owner} AND i.collection_id=${collection}::uuid
    ), matches AS (
      SELECT p.kind,p.key,p.title FROM (${sql.raw(publishedShares)}) p JOIN links l ON l.url=${origin} || CASE p.kind
        WHEN 'resource' THEN '/resources/' WHEN 'archive' THEN '/archive/' WHEN 'fandom' THEN '/fandoms/' WHEN 'creator' THEN '/creators/'
        WHEN 'pack' THEN '/starter-packs/' ELSE '/lost-and-found/' END || p.key
      UNION SELECT 'resource',r.slug,r.title FROM public.directory_resource r JOIN links l ON l.url=split_part(r.canonical_url,'#',1)
    )
    SELECT kind,key,title FROM matches ORDER BY title,kind,key LIMIT ${limit}`.execute(db);
  return rows;
}
