import type { Pool } from "pg";
import { parseEditorialCatalog } from "./catalog-format";

// Only public projections, and explicit columns even when a projection contains attribution.
export async function exportEditorialCatalog(pool: Pool) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: [catalog] } = await db.query(`
      SELECT 1 AS version,
        ARRAY(SELECT jsonb_build_object('slug',c.slug,'name',c.name,'parent',p.slug)
          FROM public.directory_category c LEFT JOIN public.directory_category p ON p.id=c.parent_id ORDER BY c.slug LIMIT 2001) AS "directoryCategories",
        ARRAY(SELECT jsonb_build_object('slug',slug,'name',name) FROM
          (SELECT DISTINCT category AS slug,category_name AS name FROM public.fandom_catalog) c ORDER BY slug LIMIT 2001) AS "fandomCategories",
        ARRAY(SELECT jsonb_build_object('slug',t.slug,'name',t.name,'aliases',
          ARRAY(SELECT a.name FROM public.fandom_public_tag_alias a WHERE a.tag=t.slug ORDER BY a.name)) FROM (
          SELECT DISTINCT t.slug,t.name FROM public.fandom_catalog f
          CROSS JOIN LATERAL unnest(f.tag_slugs,f.tags) AS t(slug,name)
          UNION SELECT slug,name FROM public.starter_pack_tags) t ORDER BY t.slug LIMIT 2001) AS tags,
        ARRAY(SELECT jsonb_build_object('schemaVersion',1,'slug',r.slug,'title',r.title,'canonicalUrl',r.canonical_url,'description',r.description,
          'categories',ARRAY(SELECT c.slug FROM public.directory_resource_category l JOIN public.directory_category c ON c.id=l.category_id
            WHERE l.resource_id=r.id ORDER BY c.slug),
          'claims',ARRAY(SELECT jsonb_build_object('type',claim_type,'value',value,'evidenceUrl',evidence_url,
            'observedAt',observed_at,'status',verification_state) FROM public.directory_claim c WHERE c.resource_id=r.id
            ORDER BY claim_type,evidence_url,observed_at,value,verification_state),
          'alternatives',ARRAY(SELECT jsonb_build_object('slug',slug,'reason',reason) FROM public.directory_alternative a
            WHERE a.resource_id=r.id ORDER BY slug)) FROM public.directory_resource r ORDER BY r.slug LIMIT 2001) AS resources,
        ARRAY(SELECT jsonb_build_object('slug',f.slug,'draft',jsonb_build_object('title',title,'summary',summary,'category',category,
          'introduction',introduction,'aliases',aliases,'tags',tag_slugs,'appearance',appearance),
          'links',ARRAY(SELECT jsonb_build_object('kind',l.kind,'slug',l.slug,'spoiler',l.spoiler) FROM (
            SELECT 'resource' AS kind,slug,spoiler FROM public.fandom_resources WHERE fandom=f.slug
            UNION ALL SELECT 'archive',slug,spoiler FROM public.fandom_archive WHERE fandom=f.slug) l ORDER BY kind,slug))
          FROM public.fandom_catalog f ORDER BY f.slug LIMIT 2001) AS fandoms,
        ARRAY(SELECT jsonb_build_object('slug',c.slug,'kind',c.kind,'document',
          (a.item->'document') || CASE WHEN a.item ? 'ratio' THEN jsonb_build_object('ratio',
          (a.item->'ratio') - 'provenance' - 'countsPublic') ELSE '{}'::jsonb END)
          FROM public.archive_catalog c CROSS JOIN LATERAL (SELECT public.read_archive(c.slug) AS item) a ORDER BY c.slug LIMIT 2001) AS archive,
        ARRAY(SELECT jsonb_build_object('slug',slug,'draft',jsonb_build_object(
          'title',title,'summary',summary,'description',description,'aliases',aliases,'classifications',classifications,'tags',tags,
          'accounts',accounts,'evidence',evidence,'links',ARRAY(SELECT l - 'title' FROM unnest(links) AS l ORDER BY l->>'kind',l->>'slug')))
          FROM public.creator_catalog ORDER BY slug LIMIT 2001) AS creators,
        ARRAY(SELECT jsonb_build_object('slug',p.slug,'draft',jsonb_build_object(
          'title',title,'description',description,'banner',banner,'tags',ARRAY(SELECT unnest(tags) ORDER BY 1),'fandom',fandom,
          'items',ARRAY(SELECT jsonb_build_object('kind',i.kind,'slug',i.slug)
            FROM public.starter_pack_items i WHERE i.pack=p.slug ORDER BY i.position)))
          FROM public.starter_pack_catalog p ORDER BY p.slug LIMIT 2001) AS packs
    `);
    return parseEditorialCatalog(catalog);
  } finally {
    try { await db.query("ROLLBACK"); }
    finally { db.release(); }
  }
}
