import type { Pool } from "pg";
import { z } from "zod";
import { directorySlug } from "../../directory/input";

const note = (max: number) => z.string().trim().min(1).max(max).refine((value) => !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value));
export const takedownInput = z.object({ slug: directorySlug, details: note(2000) });
export const appealInput = z.object({ previous: z.uuid(), details: note(2000) });
export const rightsReview = z.object({ id: z.uuid(), decision: z.enum(["accept","decline"]), reason: note(500) });
export type RightsRequest = {
  id: string; slug: string; kind: "takedown" | "appeal"; state: "pending" | "accepted" | "declined";
  effect: "hidden" | "restored" | "none" | null; previousEffect: "hidden" | "restored" | "none" | null;
  details: string | null; reason: string | null; createdAt: string; canAppeal: boolean; canReview: boolean;
};

export async function readRightsRequests(pool: Pool, sessionId: string, staff: boolean, after: string | null) {
  const { rows: [row] } = await pool.query<{ result: RightsRequest[] | null }>("SELECT public.read_rights_requests($1,$2,$3) AS result",[sessionId,staff,after]);
  return row?.result ?? null;
}
