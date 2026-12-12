import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";
import { draftInput } from "../library/input";

export const extensionOrigin = z.string().regex(/^chrome-extension:\/\/[a-p]{32}$/);
export const challengeInput = z.string().regex(/^[a-f0-9]{64}$/);
export const extensionSecret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const extensionOperation = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("exchange"), verifier: extensionSecret }),
  z.object({ operation: z.literal("collections") }),
  draftInput.extend({ operation: z.literal("save") }),
]);
export const extensionHash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function exchangeAccess(pool: Pool, verifier: string) {
  const token = randomBytes(32).toString("base64url");
  const { rows: [row] } = await pool.query<{ accepted: boolean }>(
    "SELECT public.extension_redeem($1,$2) AS accepted",[extensionHash(verifier),extensionHash(token)]);
  return row.accepted ? token : null;
}

export async function extensionOwner(pool: Pool, authorization: string | null) {
  const secret = authorization?.startsWith("Bearer ") && extensionSecret.safeParse(authorization.slice(7)).data;
  if (!secret) return null;
  const { rows: [row] } = await pool.query<{ owner: string | null }>("SELECT public.extension_owner($1) AS owner",[extensionHash(secret)]);
  return row.owner;
}
