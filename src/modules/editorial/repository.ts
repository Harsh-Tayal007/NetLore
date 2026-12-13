import { isDeepStrictEqual } from "node:util";
import type { Pool } from "pg";
import { snapshotInput, type Snapshot } from "./input";

export type Viewer = { verified: boolean; vote: -1 | 0 | 1; canPropose: boolean; canManage: boolean };
export type ReviewRow = { id: string; title: string; state: string; highRisk: boolean; createdAt: string; approvals: number };
export type ReportRow = { id: string; title: string; slug: string; reason: string; details: string; state: string; createdAt: string; canReview: boolean };
export type ReviewDetail = {
  id: string; state: string; payload: Snapshot; base: Snapshot | null; baseRevision: number | null; currentRevision: number | null;
  revertRevision: number | null; highRisk: boolean; proposer: string; canReview: boolean; canPublish: boolean; assigned: boolean; assignedToMe: boolean;
  publicationStatus?: string; canRejectUnchanged?: boolean;
  decisions: { decision: string; reason: string; at: string; reviewer: string }[];
};

export async function editorialViewer(pool: Pool, sessionId: string, slug = "") {
  const { rows: [row] } = await pool.query<{ result: Viewer | null }>("SELECT public.editorial_viewer($1,$2) AS result", [sessionId, slug]);
  return row?.result ?? null;
}

export async function editorialQueue<T extends "reviews" | "reports">(pool: Pick<Pool, "query">, sessionId: string, kind: T, state: string, after: string | null) {
  const { rows: [row] } = await pool.query<{ result: (T extends "reviews" ? ReviewRow : ReportRow)[] | null }>(
    "SELECT public.editorial_queue($1,$2,$3,$4) AS result", [sessionId, kind, state, after]);
  return row?.result ?? null;
}

// Compare the stored snapshots before input normalization. Only the first
// alternatives on the original publication qualify for an automatic reason.
export function publicationReasonPolicy(draft: Pick<ReviewDetail,
  "base" | "payload" | "baseRevision" | "currentRevision" | "highRisk" | "revertRevision">) {
  const routine = draft.highRisk === false && draft.revertRevision === null;
  const firstAlternatives = routine && draft.baseRevision === 1 && draft.currentRevision === 1 &&
    draft.base?.alternatives?.length === 0 && draft.payload.alternatives.length > 0 &&
    isDeepStrictEqual(draft.base, { ...draft.payload, alternatives: [] });
  return {
    reasonRequired: !routine || (draft.baseRevision !== null && !firstAlternatives),
    automaticReason: firstAlternatives ? "First publication of resource alternatives by authorized staff." : "",
  };
}

export async function reviewDetail(pool: Pick<Pool, "query">, sessionId: string, id: string) {
  const { rows: [row] } = await pool.query<{ result: ReviewDetail | null }>("SELECT public.editorial_review_detail($1,$2) AS result", [sessionId, id]);
  if (!row?.result) return null;
  const payload = snapshotInput.safeParse(row.result.payload);
  if (!payload.success) return undefined;
  return { ...row.result, ...publicationReasonPolicy(row.result), payload: payload.data,
    base: snapshotInput.safeParse(row.result.base).data ?? null };
}

export async function editorialResult(pool: Pool, query: string, values: unknown[]) {
  try {
    const { rows: [row] } = await pool.query<{ result: string }>(query, values);
    return row?.result ?? "unavailable";
  } catch (error) {
    return error && typeof error === "object" && "code" in error && ["23505", "40001", "40P01"].includes(String(error.code))
      ? "conflict" : "unavailable";
  }
}
