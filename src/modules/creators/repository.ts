import type { Pool } from "pg";
import type { platforms } from "./input";
import { directorySlug } from "../directory/input";

type CreatorLink = { slug: string; title?: string; kind: "fandom" | "resource" | "archive" };
export type CreatorEntry = {
  slug: string; title: string; summary: string; description: string; aliases: string[]; classifications: string[]; tags: string[];
  accounts: { platform: typeof platforms[number]; url: string; handle: string; primary: boolean; observed: string | null }[];
  evidence: { url: string; note: string }[]; links: CreatorLink[]; published_at?: Date;
  author_handle?: string | null; author_name?: string | null;
};
export type CreatorDraft = CreatorEntry & { state: string; head: number; current: number | null; canPublish: boolean; canWithdraw: boolean };
export const creatorPageSize = 24;

export async function listCreators(pool: Pool, { query = "", platform, fandom, classification, tag, after, recent }: {
  query?: string; platform?: string; fandom?: string; classification?: string; tag?: string; after?: string; recent?: boolean;
}) {
  // The sort modes are closed choices. Recent is intentionally a bounded first-page view.
  const { rows } = await pool.query<CreatorEntry>(
    "SELECT * FROM public.creator_catalog WHERE ($1::text IS NULL OR slug>$1) AND ($2::text='' OR strpos(lower(normalize(title || ' ' || summary || ' ' || array_to_string(aliases || tags,' '), NFC)), lower(normalize($2, NFC)))>0 " +
    "OR EXISTS(SELECT FROM unnest(accounts) a WHERE strpos(lower(normalize(a->>'handle', NFC)),lower(normalize($2, NFC)))>0)) " +
    "AND ($3::text IS NULL OR EXISTS(SELECT FROM unnest(accounts) a WHERE a->>'platform'=$3)) " +
    "AND ($4::text IS NULL OR EXISTS(SELECT FROM unnest(links) l WHERE l->>'kind'='fandom' AND l->>'slug'=$4)) " +
    "AND ($5::text IS NULL OR $5=ANY(classifications)) AND ($6::text IS NULL OR $6=ANY(tags)) ORDER BY " +
    (recent ? "published_at DESC,slug LIMIT 24" : "slug LIMIT 25"),
    [recent ? null : after ?? null, query, platform ?? null, fandom ?? null, classification ?? null, tag ?? null],
  );
  return { rows: rows.slice(0,creatorPageSize), next: rows.length > creatorPageSize ? rows[creatorPageSize-1].slug : null };
}

export async function creatorFacets(pool: Pool) {
  const [fandoms, tags] = await Promise.all([
    pool.query<{ slug: string; title: string }>("SELECT DISTINCT l->>'slug' AS slug,l->>'title' AS title FROM public.creator_catalog CROSS JOIN LATERAL unnest(links) l WHERE l->>'kind'='fandom' ORDER BY title LIMIT 100"),
    pool.query<{ tag: string }>("SELECT DISTINCT unnest(tags) AS tag FROM public.creator_catalog ORDER BY tag LIMIT 100"),
  ]);
  return { fandoms: fandoms.rows, tags: tags.rows.map(({ tag }) => tag) };
}

export async function readCreator(pool: Pool, slug: string) {
  const { rows } = await pool.query<CreatorEntry>("SELECT * FROM public.creator_catalog WHERE slug=$1", [slug]);
  return rows[0] ?? null;
}

export async function creatorPaths(pool: Pool) {
  const { rows } = await pool.query<{ slug: string }>("SELECT slug FROM public.creator_catalog ORDER BY slug LIMIT 10000");
  return rows.map(({ slug }) => "/creators/" + slug);
}

export async function publishedCreatorBookmarkUrl(pool: Pool, origin: string, slug: string) {
  if (!directorySlug.safeParse(slug).success) return undefined;
  const { rowCount } = await pool.query("SELECT 1 FROM public.creator_catalog WHERE slug=$1",[slug]);
  return rowCount ? new URL("/creators/"+slug,origin).href : undefined;
}

export async function creatorStaff<T>(pool: Pick<Pool, "query">, session: string, slug: string | null, query = "", state?: string, after?: string) {
  const { rows: [row] } = await pool.query<{ data: T | null }>("SELECT public.creator_staff($1,$2,$3,$4,$5) AS data",[session,slug,query,state ?? null,after ?? null]);
  return row.data;
}

export async function creatorHasUnavailableLinks(pool: Pick<Pool, "query">, draft: CreatorDraft) {
  if (!draft.links.length) return false;
  const { rows: [result] } = await pool.query<{ missing: boolean }>(`
    SELECT EXISTS(
      SELECT FROM jsonb_to_recordset($1::jsonb) link(kind text,slug text)
      WHERE NOT CASE link.kind WHEN 'fandom' THEN EXISTS (SELECT FROM public.fandom_catalog f WHERE f.slug=link.slug)
        WHEN 'archive' THEN EXISTS (SELECT FROM public.archive_catalog a WHERE a.slug=link.slug)
        WHEN 'resource' THEN EXISTS (SELECT FROM public.directory_resource r WHERE r.slug=link.slug)
        ELSE false END) AS missing`, [JSON.stringify(draft.links)]);
  return result.missing;
}

export async function changeCreator(pool: Pick<Pool, "query">, session: string, operation: string, slug: string, head: number | null, payload: object) {
  const { rows: [row] } = await pool.query<{ outcome: string }>("SELECT public.creator_mutate($1,$2,$3,$4,$5) AS outcome",
    [session,operation,slug,head,payload]);
  return row.outcome;
}
