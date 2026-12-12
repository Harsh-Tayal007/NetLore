import type { Pool } from "pg";

export type Availability = "up" | "degraded" | "blocked" | "redirected" | "gone" | "unknown";
export type ResourceMonitoring = {
  summary: { state: Availability; stale: boolean; last_checked_at: Date; last_success_at: Date | null } | null;
  history: { id: string; checked_at: Date; outcome: Availability; status: number | null; reason_code: string }[];
};

export async function readResourceMonitoring(pool: Pool, id: string, revision: number): Promise<ResourceMonitoring> {
  type Summary = Omit<NonNullable<ResourceMonitoring["summary"]>, "last_checked_at" | "last_success_at"> & {
    last_checked_at: string; last_success_at: string | null;
  };
  type Entry = Omit<ResourceMonitoring["history"][number], "checked_at"> & { checked_at: string };
  const { rows: [row] } = await pool.query<{ summary: Summary | null; history: Entry[] }>(`
    SELECT (
      SELECT row_to_json(summary) FROM (
        SELECT state, stale, last_checked_at, last_success_at FROM public.directory_health
        WHERE resource_id = $1 AND revision = $2
      ) summary
    ) AS summary,
    ARRAY(
      SELECT row_to_json(item) FROM (
        SELECT id::text, checked_at, outcome, status, reason_code FROM public.directory_health_history AS h
        WHERE resource_id = $1 AND revision = $2
        ORDER BY checked_at DESC, h.id DESC LIMIT 12
      ) item
    ) AS history
  `, [id, revision]);
  // PostgreSQL's JSON projection returns ISO timestamp strings.
  return {
    summary: row.summary && {
      ...row.summary,
      last_checked_at: new Date(row.summary.last_checked_at),
      last_success_at: row.summary.last_success_at ? new Date(row.summary.last_success_at) : null,
    },
    history: row.history.map((item) => ({ ...item, checked_at: new Date(item.checked_at) })),
  };
}

const recheckMessages: Record<string, string> = {
  queued: "Availability recheck queued.",
  limited: "A check is already queued or this host was checked recently.",
  disabled: "Live checks are unavailable until the isolated fetch service and worker are verified.",
  unapproved: "This published revision is not approved for monitoring.",
  denied: "This action requires an owner or administrator.",
  invalid: "The selected resource revision is invalid.",
  unavailable: "The recheck request is temporarily unavailable.",
};

export function recheckMessage(result?: string) {
  return result && Object.hasOwn(recheckMessages, result) ? recheckMessages[result] : undefined;
}
