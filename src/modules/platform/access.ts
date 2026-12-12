import type { Pool } from "pg";

export const assignableRoles = ["editor", "moderator", "admin", "owner"] as const;
type StaffRole = (typeof assignableRoles)[number];
export type PlatformContext = {
  user_id: string;
  staff_role: StaffRole | "member";
  profile_handle: string;
  mfa_method: "totp" | "backup" | null;
  verified_at: Date | null;
};

export type ManagementSnapshot = {
  roles: { handle: string; role: string }[];
  audit: { id: string; action: string; target: string | null; value: string; occurred_at: string;
    publication_reason?: string | null; editorial_note?: string | null }[];
  registrationEnabled: boolean;
};

export async function platformContext(pool: Pool, sessionId: string) {
  const result = await pool.query<PlatformContext>("SELECT * FROM public.platform_context($1)", [sessionId]);
  return result.rows[0];
}

export async function platformSnapshot(pool: Pool, sessionId: string) {
  const result = await pool.query<{ data: ManagementSnapshot | Record<string, never> | null }>(
    "SELECT public.platform_snapshot($1) AS data", [sessionId],
  );
  return result.rows[0].data;
}

export async function bootstrapOwner(pool: Pool, handle: string) {
  const result = await pool.query<{ outcome: string }>(
    "SELECT public.platform_bootstrap_owner($1,$2) AS outcome", [handle, crypto.randomUUID()],
  );
  return result.rows[0].outcome;
}

export async function changePlatform(pool: Pool, sessionId: string, action: string, target: string, value: string) {
  const result = await pool.query<{ outcome: string }>(
    "SELECT public.platform_mutate($1,$2,$3,$4,$5) AS outcome",
    [sessionId, action, target, value, crypto.randomUUID()],
  );
  return result.rows[0].outcome;
}

export async function registrationFlag(pool: Pool) {
  const result = await pool.query<{ enabled: boolean }>(
    "SELECT enabled FROM public.feature_flag WHERE key = 'local_registration'",
  );
  return result.rows[0]?.enabled === true;
}

export async function recordMfa(pool: Pool, sessionId: string, method: "totp" | "backup") {
  const result = await pool.query(`
    INSERT INTO public.staff_mfa_proof (session_id, factor_id, method)
    SELECT s.id, f.id, $2 FROM public.auth_session s
    JOIN public.auth_user u ON u.id = s.user_id AND u.two_factor_enabled
    JOIN public.auth_two_factor f ON f.user_id = s.user_id AND f.verified
    WHERE s.id = $1 AND s.expires_at > clock_timestamp()
    ON CONFLICT (session_id) DO UPDATE SET factor_id = excluded.factor_id,
      method = excluded.method, verified_at = clock_timestamp()
  `, [sessionId, method]);
  if (result.rowCount !== 1) throw new Error("The verified factor did not match an active session.");
}
