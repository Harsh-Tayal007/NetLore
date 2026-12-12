import type { Pool } from "pg";
import type { z } from "zod";
import type { reportKinds, reportStates } from "./input";

type Kind = z.infer<typeof reportKinds>;
type State = z.infer<typeof reportStates>;
export type QueueReport = {
  id: string; kind: Kind; state: State; slug: string; title: string | null; fandom: string | null;
  reason: string; details: string; evidence: string | null; version: number; createdAt: string;
  assignee: string | null; mine: boolean; canAct: boolean; canAssign: boolean; canWithdraw: boolean;
  previous: string | null; correction: string | null; decision: string | null;
  history: { action: string; at: string; actor: string | null }[];
};
export type OwnReport = Pick<QueueReport,"id" | "kind" | "state" | "slug" | "createdAt" | "correction" | "decision"> &
  { details: string | null; appeal: boolean; canAppeal: boolean };
export type ReportFilters = { state?: State; kind?: Kind; fandom?: string; assignment?: "mine" | "unassigned"; after?: string };

export async function readCommunityQueue(pool: Pool, session: string, scoped: boolean, filters: ReportFilters) {
  const { rows: [row] } = await pool.query<{ result: QueueReport[] | null }>(
    "SELECT public.community_report_queue($1,$2,$3,$4,$5,$6,$7) AS result",
    [session,scoped,filters.state,filters.kind,filters.fandom,filters.assignment,filters.after]);
  return row.result;
}
export async function readOwnReports(pool: Pool, session: string, after?: string) {
  const { rows: [row] } = await pool.query<{ result: OwnReport[] | null }>(
    "SELECT public.own_community_reports($1,$2) AS result",[session,after]);
  return row.result;
}
const catalogs = { fandom: "fandom_catalog", creator: "creator_catalog", pack: "starter_pack_catalog",
  resource: "directory_resource", archive: "archive_catalog" } as const;

export async function reportOptions(pool: Pool, kind: Kind, slug: string) {
  const [record, contexts] = await Promise.all([
    pool.query<{ title: string }>(`SELECT title FROM public.${catalogs[kind]} WHERE slug=$1`,[slug]),
    pool.query<{ fandom: string; title: string }>(
      "SELECT fandom,title FROM public.community_report_contexts WHERE kind=$1 AND slug=$2 ORDER BY title,fandom",[kind,slug]),
  ]);
  return record.rows[0] ? { title: record.rows[0].title, contexts: contexts.rows } : null;
}
