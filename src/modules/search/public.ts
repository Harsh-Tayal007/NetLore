import type { Pool } from "pg";
import { searchPageSize, type PublicSearchFilters, type PublicSearchKind, type SearchFilters, type SearchKind } from "./input";

export type PublicSearchResult<Kind extends PublicSearchKind = PublicSearchKind> = {
  kind: Kind; slug: string; title: string; description: string;
  source: string | null; tags: string[]; fandoms: string[]; score: number;
};

export const publishedSearchRecords = `
  SELECT 'resource'::text AS kind,r.slug,r.title,r.description,r.host AS source,
    ARRAY[r.slug] AS aliases,ARRAY[]::text[] AS tags,ARRAY[]::text[] AS tag_keys,
    ARRAY(SELECT c.slug FROM public.directory_resource_category j JOIN public.directory_category c ON c.id=j.category_id WHERE j.resource_id=r.id) AS categories,
    ARRAY(SELECT f.fandom FROM public.fandom_resources f WHERE f.slug=r.slug AND NOT f.spoiler) AS fandoms,
    ARRAY[]::text[] AS platforms,(SELECT h.published_at FROM public.directory_history h WHERE h.resource_id=r.id AND h.revision_no=r.revision) AS stamp,
    ARRAY[]::text[] AS precisions,coalesce(health.state,'unknown') AS availability
    FROM public.directory_resource r LEFT JOIN public.directory_health health ON health.resource_id=r.id AND health.revision=r.revision
  UNION ALL
  SELECT 'archive',a.slug,a.title,a.summary,'Archive',ARRAY[a.slug],ARRAY[]::text[],ARRAY[]::text[],ARRAY[a.kind],
    ARRAY(SELECT f.fandom FROM public.fandom_archive f WHERE f.slug=a.slug AND NOT f.spoiler),
    ARRAY[]::text[], m.published_at,m.precisions,NULL
    FROM public.archive_catalog a JOIN public.archive_search_metadata m ON m.slug=a.slug
  UNION ALL
  SELECT 'fandom',f.slug,f.title,f.summary,f.category_name, f.aliases || ARRAY[f.slug] ||
     ARRAY(SELECT a.name FROM public.fandom_public_tag_alias a WHERE a.tag=ANY(f.tag_slugs)),
    f.tags,f.tag_slugs,ARRAY[f.category],ARRAY[f.slug],ARRAY[]::text[],f.published_at,ARRAY[]::text[],NULL
    FROM public.fandom_catalog f
  UNION ALL
  SELECT 'creator',c.slug,c.title,c.summary,c.accounts[1]->>'platform',
    c.aliases || ARRAY[c.slug] || ARRAY(SELECT a->>'handle' FROM unnest(c.accounts) a),
    c.tags, c.tags,c.classifications,ARRAY(SELECT l->>'slug' FROM unnest(c.links) l WHERE l->>'kind'='fandom'),
    ARRAY(SELECT a->>'platform' FROM unnest(c.accounts) a),c.published_at,ARRAY[]::text[],NULL
    FROM public.creator_catalog c
  UNION ALL
  SELECT 'pack',p.slug,p.title,p.description,p.fandom_title,ARRAY[p.slug],
    ARRAY(SELECT t.name FROM public.starter_pack_tags t WHERE t.slug=ANY(p.tags)),p.tags,ARRAY[]::text[],
    CASE WHEN p.fandom IS NULL THEN ARRAY[]::text[] ELSE ARRAY[p.fandom] END,
    ARRAY[]::text[],p.published_at,ARRAY[]::text[],NULL
    FROM public.starter_pack_catalog p
`;

const lostSearchRecords = `
  UNION ALL SELECT 'lost',l.id::text,l.title,l.description,'Lost & Found',ARRAY[l.id::text],l.tags,l.tags,ARRAY[l.kind],
    ARRAY[]::text[],ARRAY[]::text[],l.published_at,ARRAY[]::text[],NULL FROM public.lost_catalog l
`;

async function searchRecords<Kind extends PublicSearchKind>(pool: Pick<Pool,"query">, filters: PublicSearchFilters, includeLost: boolean) {
  const { q,kind,category,tag,fandom,platform,since,precision,availability,page } = filters;
  const { rows } = await pool.query<PublicSearchResult<Kind>>(`
    WITH needle AS (SELECT lower(normalize($1::text,NFC)) AS q),
    matching AS (
      SELECT r.*,CASE
        WHEN n.q='' THEN 1
        WHEN lower(normalize(r.title,NFC))=n.q THEN 100
        WHEN EXISTS (SELECT FROM unnest(r.aliases) a WHERE lower(normalize(a,NFC)) IN (n.q,replace(n.q,' ','-'))) THEN 90
        WHEN starts_with(lower(normalize(r.title,NFC)),n.q) THEN 80
        WHEN EXISTS (SELECT FROM unnest(r.tags) t WHERE lower(normalize(t,NFC))=n.q) THEN 70
        WHEN strpos(lower(normalize(r.title,NFC)),n.q)>0 THEN 60
        WHEN EXISTS (SELECT FROM unnest(r.aliases || r.tags) a WHERE strpos(lower(normalize(a,NFC)),n.q)>0) THEN 50
        WHEN strpos(lower(normalize(concat_ws(' ',r.description,r.source),NFC)),n.q)>0 THEN 30
        ELSE 0 END AS score
      FROM (${publishedSearchRecords}${includeLost ? lostSearchRecords : ""}) r CROSS JOIN needle n
      WHERE ($2::text IS NULL OR r.kind=$2) AND ($3::text IS NULL OR $3=ANY(r.categories)) AND ($4::text IS NULL OR EXISTS (
          SELECT FROM unnest(r.tags || r.tag_keys) t WHERE lower(normalize(t,NFC))=lower(normalize($4,NFC))))
        AND ($5::text IS NULL OR $5=ANY(r.fandoms)) AND ($6::text IS NULL OR $6=ANY(r.platforms))
        AND ($7::date IS NULL OR r.stamp >= ($7::date::timestamp AT TIME ZONE 'UTC'))
        AND ($8::text IS NULL OR $8=ANY(r.precisions)) AND ($9::text IS NULL OR $9=r.availability)
    )
    SELECT kind,slug,title,left(description,300) AS description,source,tags,fandoms,score
    FROM matching WHERE score>0 ORDER BY score DESC,stamp DESC NULLS LAST,kind,slug OFFSET $10 LIMIT $11`,
    [q,kind ?? null,category ?? null,tag || null,fandom ?? null,platform ?? null,since ?? null,precision ?? null,availability ?? null,
      (page-1)*searchPageSize,searchPageSize+1]);
  return { rows:rows.slice(0,searchPageSize), next:page<20 && rows.length>searchPageSize };
}

export function searchPublic(pool: Pick<Pool,"query">, filters: PublicSearchFilters) {
  return searchRecords<PublicSearchKind>(pool,filters,true);
}

export function searchCatalog(pool: Pick<Pool,"query">, filters: SearchFilters) {
  return searchRecords<SearchKind>(pool,filters,false);
}

