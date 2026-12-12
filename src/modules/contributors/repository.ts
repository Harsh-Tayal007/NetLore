import { sql } from "kysely";
import type { Pool } from "pg";
import type { AppDb } from "../../db/database";

export type AccountContributions = { bio: string | null; invites: { id: string; expiresAt: string }[]; application: string | null };
export type Suggestion = { id: string; title: string; body: string; state: string; response: string | null; createdAt: string };
export type StaffInvitations = { id: string; handle: string; state: string; createdAt: string; expiresAt: string };
export type StaffApplication = { id: string; handle: string; motivation: string; expertise: string; links: string[]; canReview: boolean; createdAt: string };
export type StaffCredit = { id: string; handle: string | null; title: string; slug: string; revision: number; type: "submission" | "review"; awardedAt: string };
export type StaffSuggestion = Pick<Suggestion,"id"|"title"|"body"|"createdAt"> & { canReview: boolean };
type Queues = { invites: StaffInvitations; applications: StaffApplication; credits: StaffCredit; suggestions: StaffSuggestion };
type PrivateReads = { account: AccountContributions; suggestions: Suggestion[] };
type PublicProfile = {
  handle: string; displayName: string; bio: string | null; total: number; submissions: number; reviews: number;
  credits: { slug: string; title: string; revision: number; type: "submission" | "review"; awardedAt: Date }[];
  activity?: { day: string; count: number }[];
};
export const creditNames = { submission: "Accepted proposal", review: "Approval" } as const;

export async function applicationsOpen(pool: Pool) {
  const { rows: [row] } = await pool.query<{ enabled: boolean }>("SELECT enabled FROM public.feature_flag WHERE key='contributor_applications'");
  return row?.enabled === true;
}

export async function contributorPrivate<T extends keyof PrivateReads>(pool: Pool, session: string, kind: T) {
  const { rows: [row] } = await pool.query<{ data: PrivateReads[T] | null }>("SELECT public.contributor_private($1,$2) AS data", [session,kind]);
  return row?.data ?? null;
}

export async function contributorQueue<T extends keyof Queues>(pool: Pool, session: string, kind: T, after: string | null) {
  const { rows: [row] } = await pool.query<{ data: Queues[T][] | null }>("SELECT public.contributor_queue($1,$2,$3) AS data", [session,kind,after]);
  return row?.data ?? null;
}

export async function listPublicContributors(db: AppDb, after?: string) {
  let query = db.selectFrom("contributor_credit").select(["handle","display_name as displayName",
    sql<number>`count(DISTINCT (resource_id, revision_no))::integer`.as("total"),
  ]).groupBy(["handle","display_name"]);
  if (after) query = query.where("handle",">",after);
  const rows = await query.orderBy("handle").limit(26).execute();
  return { rows: rows.slice(0,25), next: rows.length > 25 ? rows[24].handle : null };
}

export function readPublicContributor(db: AppDb, handle: string, window?: { from: string; through: string }): Promise<PublicProfile | null> {
  return db.transaction().setIsolationLevel("repeatable read").setAccessMode("read only").execute(async (tx) => {
    const profile = await tx.selectFrom("contributor_profile").select(["handle","display_name as displayName","bio"])
      .where(sql<string>`lower(handle)`,"=",handle.toLowerCase()).executeTakeFirst();
    if (!profile) return null;
    const totals = await tx.selectFrom("contributor_credit").where("handle","=",profile.handle)
      .select([
        sql<number>`count(DISTINCT (resource_id,revision_no))::integer`.as("total"),
        sql<number>`count(DISTINCT (resource_id,revision_no)) FILTER (WHERE credit_type='submission')::integer`.as("submissions"),
        sql<number>`count(DISTINCT (resource_id,revision_no)) FILTER (WHERE credit_type='review')::integer`.as("reviews"),
      ]).executeTakeFirstOrThrow();
    const credits = await tx.selectFrom("contributor_credit").where("handle","=",profile.handle)
      .select(["slug","title","revision_no as revision","credit_type as type","awarded_at as awardedAt"])
      .orderBy("awarded_at","desc").orderBy("slug").orderBy("revision_no","desc").orderBy("credit_type").limit(25).execute();
    if (!window) return { ...profile, ...totals, credits };
    const dateKey = sql<string>`to_char(awarded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
    const activity = await tx.selectFrom("contributor_credit").where("handle", "=", profile.handle)
      .where(sql<boolean>`awarded_at >= (${window.from}::date::timestamp AT TIME ZONE 'UTC')
        AND awarded_at < (${window.through}::date::timestamp AT TIME ZONE 'UTC')`)
      .select([dateKey.as("day"), sql<number>`count(*)::integer`.as("count")])
      .groupBy(dateKey).orderBy("day").execute();
    return { ...profile, ...totals, credits, activity };
  });
}
