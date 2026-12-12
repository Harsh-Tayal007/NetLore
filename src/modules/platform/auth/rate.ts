import { createHmac } from "node:crypto";
import type { Pool } from "pg";

const budgets: Record<string, { global: number; subject: number; seconds: number }> = {
  "/api/auth/sign-in/email": { global: 120, subject: 8, seconds: 60 },
  "/api/auth/sign-up/email": { global: 60, subject: 5, seconds: 60 },
  "/api/auth/request-password-reset": { global: 60, subject: 5, seconds: 600 },
  "/api/auth/reset-password": { global: 60, subject: 5, seconds: 60 },
  "/api/auth/email-otp/send-verification-otp": { global: 60, subject: 3, seconds: 300 },
  "/api/auth/email-otp/verify-email": { global: 120, subject: 5, seconds: 300 },
};

export async function authBudget(pool: Pool, secret: string, path: string, subject: string | undefined) {
  const limits = budgets[path];
  if (!limits) return null;
  async function consume(key: string, limit: number, seconds: number) {
    const bucket = createHmac("sha256",secret).update(JSON.stringify(["auth-budget",path,key])).digest("hex");
    const { rows: [row] } = await pool.query<{ allowed: boolean }>("SELECT public.consume_auth_budget($1,$2,$3) AS allowed", [bucket,limit,seconds]);
    return row?.allowed === true;
  }
  if (!await consume("global",limits.global,60)) return 60;
  return subject && !await consume(`subject:${subject}`,limits.subject,limits.seconds) ? limits.seconds : null;
}
