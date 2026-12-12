import type { Pool } from "pg";
import type { LostFilters, LostKind, LostLead, LostRequest, LostReview, LostStatus } from "./input";

type ReadPool = Pick<Pool,"query">;
type QueueItem = { id: string; title: string; kind: LostKind; state: LostStatus | "pending" | "rejected" | "withdrawn" };
export type LostItem = {
  id: string; kind: LostKind; title: string; description: string; approximate: string | null; tags: string[]; status: LostStatus;
  original_url: string | null; evidence_url: string | null; archive_slug: string | null; archive_title: string | null;
  recovered_archive: string | null; recovered_archive_title: string | null; resource_slug: string | null;
  resource_title: string | null; resource_health: string | null; review_note: string | null;
  lead_evidence: string | null; lead_detail: string | null; snapshot_url: string | null;
};
export type LostReviewRecord = QueueItem & Pick<LostItem, "description" | "approximate" | "original_url" | "evidence_url" | "archive_slug" | "tags" | "review_note"> & {
  version: number; own: boolean;
  leads: { id: string; evidence_url: string; detail: string; snapshot_url: string | null; resource_slug: string | null; archive_slug: string | null;
    own: boolean; state: "pending" | "accepted" }[];
  history: { action: LostReview["action"]; at: string }[];
};

export async function listLost(pool: ReadPool, filters: LostFilters) {
  const { rows } = await pool.query<LostItem>(`SELECT * FROM public.lost_catalog
    WHERE ($1='' OR strpos(lower(normalize(concat_ws(' ',title,description,original_url,array_to_string(tags,' ')),NFC)),lower($1))>0)
      AND ($2::text IS NULL OR kind=$2) AND ($3::text IS NULL OR status=$3)
      AND ($4::text IS NULL OR archive_slug=$4 OR recovered_archive=$4)
      AND ($5::text IS NULL OR EXISTS (SELECT FROM unnest(tags) t WHERE lower(normalize(t,NFC))=lower($5)))
      AND ($6::uuid IS NULL OR id<$6) ORDER BY id DESC LIMIT 21`,
  [filters.q,filters.kind ?? null,filters.status ?? null,filters.archive ?? null,filters.tag || null,filters.after ?? null]);
  return { rows: rows.slice(0,20), next: rows.length>20 ? rows[19].id : null };
}

export async function readLost(pool: ReadPool, id: string) {
  const { rows: [record] } = await pool.query<LostItem>("SELECT * FROM public.lost_catalog WHERE id=$1", [id]);
  return record ?? null;
}

export async function lostPaths(pool: ReadPool) {
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM public.lost_catalog ORDER BY id LIMIT 10000");
  return rows.map(({ id }) => "/lost-and-found/" + id);
}

export async function lostAlternatives(pool: ReadPool, id: string) {
  const { rows } = await pool.query<{ slug: string; title: string; reason: string }>(`SELECT DISTINCT a.slug,a.title,a.reason
    FROM public.lost_catalog q JOIN public.directory_resource r ON r.slug=q.resource_slug OR r.canonical_url=q.original_url
    JOIN public.directory_alternative a ON a.resource_id=r.id WHERE q.id=$1 ORDER BY a.slug,a.reason LIMIT 5`, [id]);
  return rows;
}

export async function lostForArchive(pool: ReadPool, slug: string) {
  const { rows } = await pool.query<Pick<LostItem,"id"|"title"|"status">>(`SELECT id,title,status FROM public.lost_catalog
    WHERE archive_slug=$1 OR recovered_archive=$1 ORDER BY published_at DESC,id DESC LIMIT 4`, [slug]);
  return rows;
}

async function command(pool: ReadPool, query: string, args: unknown[]) {
  return (await pool.query<{ result: string }>(query,args)).rows[0].result;
}

export function submitLost(pool: ReadPool, session: string, input: LostRequest) {
  return command(pool,"SELECT public.submit_lost_request($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result",
    [session,input.kind,input.title,input.description,input.original,input.evidence,input.approximate,input.tags,input.archive]);
}

export function submitLead(pool: ReadPool, session: string, input: LostLead) {
  return command(pool,"SELECT public.submit_lost_lead($1,$2,$3,$4,$5,$6,$7) AS result",
    [session,input.id,input.evidence,input.detail,input.snapshot,input.resource,input.archive]);
}

export function reviewLost(pool: ReadPool, session: string, input: LostReview) {
  return command(pool,"SELECT public.review_lost_request($1,$2,$3,$4,$5,$6) AS result",
    [session,input.id,input.version,input.action,input.lead,input.note]);
}

export async function lostQueue(pool: ReadPool, session: string, after: string | null, pending: boolean) {
  const { rows } = await pool.query<(QueueItem & { pending_leads: string })>("SELECT * FROM public.read_lost_queue($1,$2,$3)",[session,after,pending]);
  return { rows: rows.slice(0,20), next: rows.length>20 ? rows[19].id : null };
}

export async function lostReviewRecord(pool: ReadPool, session: string, id: string) {
  const { rows: [row] } = await pool.query<{ data: LostReviewRecord | null }>("SELECT public.read_lost_review($1,$2) AS data",[session,id]);
  return row.data;
}

export async function ownLostRequests(pool: ReadPool, session: string) {
  return (await pool.query<QueueItem>("SELECT * FROM public.read_own_lost_requests($1)",[session])).rows;
}
