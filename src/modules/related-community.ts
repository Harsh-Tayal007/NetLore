import type { Pool } from "pg";

export async function relatedCommunity(pool: Pick<Pool, "query">, kind: "creator" | "resource" | "archive", slug: string) {
  const packs = pool.query<{ slug: string; title: string }>(`SELECT p.slug,p.title FROM public.starter_pack_catalog p
    WHERE EXISTS (SELECT FROM public.starter_pack_items i WHERE i.pack=p.slug AND i.kind=$1 AND i.slug=$2)
    ORDER BY p.published_at DESC,p.slug LIMIT 4`,[kind,slug]);
  const creators = kind==="creator" ? null : pool.query<{ slug: string; title: string }>(`
    SELECT c.slug,c.title FROM public.creator_catalog c
    WHERE EXISTS (SELECT FROM unnest(c.links) l WHERE l->>'kind'=$1 AND l->>'slug'=$2)
    ORDER BY c.published_at DESC,c.slug LIMIT 4`,[kind,slug]);
  const [p,c] = await Promise.all([packs,creators]);
  return { packs:p.rows, creators:c?.rows ?? [] };
}
