import type { Pool } from "pg";
import type { FandomAppearance } from "../fandoms/appearance";
import { fandomStaff } from "../fandoms/repository";
import type { packFilters } from "./input";

export type PackItem = {
  kind: "creator" | "fandom" | "resource" | "archive";
  slug: string; title: string | null; summary: string | null;
  account: { url: string; handle: string; platform: string } | null;
};
export type PackSummary = {
  slug: string; title: string; description: string; banner: "orbit" | "signal" | "atlas";
  fandom: string | null; fandom_title: string | null; tags: string[];
  author_name?: string | null; author_handle?: string | null;
};
export type PackDetail = PackSummary & { items: PackItem[] };
export type StaffPack = PackDetail & {
  head: number; current: number | null; state: string; canPublish: boolean; canWithdraw: boolean;
};
export function packHasUnavailableRecords(draft: StaffPack) {
  return !!(draft.fandom && !draft.fandom_title) || draft.items.some(({ title }) => title === null);
}
export type PackTag = { slug: string; name: string };
export const packListSize = 24;

export async function listPacks(pool: Pool, filters: Partial<ReturnType<typeof packFilters>>, limit = packListSize) {
  const { rows } = await pool.query<PackSummary>(`
    SELECT p.* FROM public.starter_pack_catalog p
    WHERE ($1::text IS NULL OR p.slug>$1) AND ($2::text IS NULL OR p.fandom=$2)
      AND ($3::text IS NULL OR $3=ANY(p.tags))
      AND ($4::text IS NULL OR EXISTS(SELECT FROM public.starter_pack_items i WHERE i.pack=p.slug AND i.kind=$4))
      AND (strpos(lower(normalize(p.title || ' ' || p.description || ' ' || coalesce(p.fandom_title,''),NFC)), lower($5))>0
        OR strpos(p.slug,lower($5))>0 OR EXISTS(SELECT FROM public.starter_pack_tags t
          WHERE t.slug=ANY(p.tags) AND strpos(lower(normalize(t.name,NFC)),lower($5))>0))
    ORDER BY p.slug LIMIT $6`,
  [filters.after ?? null, filters.fandom ?? null, filters.tag ?? null, filters.kind ?? null, filters.query ?? "", limit+1]);
  return { rows: rows.slice(0,limit), next: rows.length > limit ? rows[limit-1].slug : null };
}

export async function packTags(pool: Pool) {
  const { rows } = await pool.query<PackTag>("SELECT slug,name FROM public.starter_pack_tags ORDER BY name,slug");
  return rows;
}

export async function staffPackTags(pool: Pool, session: string) {
  return (await fandomStaff(pool,session,null,null,false))?.tags ?? null;
}

export async function packFandoms(pool: Pool, staff = false) {
  const { rows } = await pool.query<{ slug: string; title: string }>(`
    SELECT f.slug,f.title FROM public.fandom_catalog f
    WHERE $1 OR EXISTS(SELECT FROM public.starter_pack_catalog p WHERE p.fandom=f.slug)
    ORDER BY f.title,f.slug`, [staff]);
  return rows;
}

export async function readPack(pool: Pool, slug: string) {
  const { rows } = await pool.query<PackDetail>(`
    SELECT p.*, coalesce((SELECT jsonb_agg(i ORDER BY position) FROM (
        SELECT kind,slug,title,summary,account,position FROM public.starter_pack_items WHERE pack=p.slug
      ) i),'[]') AS items FROM public.starter_pack_catalog p WHERE p.slug=$1`, [slug]);
  return rows[0] ?? null;
}

export async function staffPacks<T>(pool: Pool, session: string, slug: string | null, after?: string) {
  const { rows: [row] } = await pool.query<{ data: T | null }>(
    "SELECT public.starter_pack_staff($1,$2,$3) AS data", [session, slug, after ?? null]);
  return row.data;
}

export async function mutatePack(pool: Pool, session: string, operation: string, slug: string, head: number | null, payload: object) {
  const { rows: [row] } = await pool.query<{ outcome: string }>(
    "SELECT public.starter_pack_mutate($1,$2,$3,$4,$5) AS outcome", [session,operation,slug,head,payload]);
  return row.outcome;
}

export async function packPaths(pool: Pool) {
  const { rows } = await pool.query<{ slug: string }>("SELECT slug FROM public.starter_pack_catalog ORDER BY slug LIMIT 10000");
  return rows.map(({ slug }) => "/starter-packs/" + slug);
}

export function packAppearance(banner: PackSummary["banner"]): FandomAppearance {
  return { banner, accent: "auto", icon: "grid", pattern: "dots" };
}
