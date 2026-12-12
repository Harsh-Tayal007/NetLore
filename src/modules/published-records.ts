import type { Pool } from "pg";
import { z } from "zod";

export const publishedRecordKind = z.enum(["resource", "archive"]);
export const packRecordKinds = ["resource", "archive", "creator", "fandom"] as const;
export const packRecordKind = z.enum(packRecordKinds);
export const recordLabels = { resource: "Resource", archive: "Archive entry", creator: "Creator", fandom: "Fandom" };
export type PublishedRecord = { slug: string; title: string; summary: string; source: string; category: string | null };

const catalogs = {
  resource: `SELECT r.slug, r.title, r.description AS summary, r.host AS source,
    (SELECT min(c.name) FROM public.directory_resource_category a
      JOIN public.directory_category c ON c.id=a.category_id WHERE a.resource_id=r.id) AS category
    FROM public.directory_resource r`,
  archive: `SELECT slug, title, summary, 'Archive' AS source, kind AS category FROM public.archive_catalog`,
  creator: `SELECT slug,title,summary,'Creator Directory' AS source,accounts[1]->>'handle' AS category FROM public.creator_catalog`,
  fandom: `SELECT slug,title,summary,'Fandoms' AS source,category_name AS category FROM public.fandom_catalog`,
};

export async function listPublishedRecords(pool: Pool, kind: keyof typeof catalogs, query: string) {
  const { rows } = await pool.query<PublishedRecord>(`
    SELECT * FROM (${catalogs[kind]}) AS records
    WHERE strpos(lower(normalize(title, NFC)), lower($1))>0 OR strpos(slug, lower($1))>0
       OR strpos(lower(normalize(coalesce(category, ''), NFC)), lower($1))>0
    ORDER BY title, slug LIMIT 20`, [query]);
  return rows;
}

