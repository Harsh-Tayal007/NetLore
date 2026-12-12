import type { Pool } from "pg";
import { platformContext, recordMfa, registrationFlag } from "../access";
import type { createAuth } from "./auth";
import { authInputs } from "./input";
import { authBudget } from "./rate";

const maxBodyBytes = 8192;
const responseHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export function authError(status: number, code: string, message: string, headers?: Record<string, string>) {
  return Response.json({ code, message, requestId: crypto.randomUUID() }, {
    status,
    headers: { ...responseHeaders, ...headers },
  });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return body + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export function authUnavailable() {
  return authError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
}

export async function handleAuthPost(
  request: Request,
  auth: ReturnType<typeof createAuth>,
  settings: { origin: string; registrationOpen: boolean; recoveryEnabled: boolean; verificationEnabled: boolean; rateSecret: string; pool: Pool },
) {
  const path = new URL(request.url).pathname;
  if (!Object.hasOwn(authInputs, path)) return authError(404, "NOT_FOUND", "This endpoint does not exist.");
  if (request.headers.get("origin") !== settings.origin) {
    return authError(403, "INVALID_ORIGIN", "This request must come from NetLore.");
  }
  if (path === "/api/auth/sign-up/email" && !settings.registrationOpen) {
    return authError(403, "REGISTRATION_CLOSED", "Registration is closed.");
  }
  if (["/api/auth/request-password-reset", "/api/auth/reset-password"].includes(path) && !settings.recoveryEnabled) {
    return authError(403, "RECOVERY_UNAVAILABLE", "Password recovery is unavailable.");
  }
  const emailOtp = path.startsWith("/api/auth/email-otp/");
  if (emailOtp && !settings.verificationEnabled) return authError(403, "VERIFICATION_UNAVAILABLE", "Email verification is unavailable.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return authError(415, "INVALID_CONTENT_TYPE", "Send a JSON request.");
  }
  if (Number(request.headers.get("content-length")) > maxBodyBytes) {
    return authError(413, "BODY_TOO_LARGE", "The request is too large.");
  }

  let input: unknown;
  try {
    const raw = await readBody(request);
    if (raw === null) return authError(413, "BODY_TOO_LARGE", "The request is too large.");
    input = JSON.parse(raw);
  } catch {
    return authError(422, "INVALID_INPUT", "Check the submitted fields.");
  }
  const parsed = authInputs[path as keyof typeof authInputs].safeParse(input);
  if (!parsed.success) return authError(422, "INVALID_INPUT", "Check the submitted fields.");

  // The current scope uses a shared local rate-limit bucket. Do not trust IP headers from requests.
  const headers = new Headers({
    "Content-Type": "application/json",
    Origin: settings.origin,
    "X-NetLore-Rate-Ip": "127.0.0.1",
    Cookie: request.headers.get("cookie") ?? "",
  });
  let body: object = path === "/api/auth/request-password-reset"
    ? { ...parsed.data, redirectTo: "/reset-password" }
    : parsed.data;
  try {
    if (path === "/api/auth/sign-up/email" && !await registrationFlag(settings.pool)) {
      return authError(403, "REGISTRATION_CLOSED", "Registration is closed.");
    }
    let subject = "email" in parsed.data ? parsed.data.email : "token" in parsed.data ? parsed.data.token : undefined;
    if (emailOtp) {
      const active = await auth.api.getSession({ headers });
      if (!active) return authError(401, "LOGIN_REQUIRED", "Sign in to verify your email.");
      if (active.user.emailVerified) return Response.json({ ok: true, verified: true }, { headers: responseHeaders });
      subject = active.user.id;
      body = "code" in parsed.data ? { email: active.user.email, otp: parsed.data.code } : { email: active.user.email, type: "email-verification" };
    }
    const retry = await authBudget(settings.pool, settings.rateSecret, path, subject);
    if (retry !== null) return authError(429, "RATE_LIMITED", "Too many attempts. Try again later.", { "Retry-After": String(retry) });
    if (path === "/api/auth/two-factor/disable" || path === "/api/auth/two-factor/verify-backup-code") {
      const session = await auth.api.getSession({ headers });
      if (path === "/api/auth/two-factor/disable") {
        const context = session && await platformContext(settings.pool, session.session.id);
        if (!context?.verified_at || Date.now() - context.verified_at.getTime() >= 5 * 60_000) {
          return authError(403, "FRESH_MFA_REQUIRED", "Verify your second factor again before replacing it.");
        }
      } else if (session) {
        return authError(403, "RECOVERY_SIGN_IN_REQUIRED", "Use a recovery code during sign-in.");
      }
    }
    const response = await auth.handler(new Request(new URL(path, settings.origin), {
      method: "POST", headers, body: JSON.stringify(body),
    }));
    if (response.status >= 500) return authUnavailable();
    if (response.status === 429) {
      return authError(429, "RATE_LIMITED", "Too many attempts. Wait a minute and try again.", {
        "Retry-After": response.headers.get("retry-after") ?? "60",
      });
    }
    if (!response.ok) {
      return authError(response.status, "AUTH_REJECTED", "The authentication request was rejected.");
    }
    const resultHeaders = new Headers(responseHeaders);
    const cookies = response.headers.getSetCookie();
    for (const cookie of cookies) resultHeaders.append("Set-Cookie", cookie);
    let result: object = { ok: true };
    if (path === "/api/auth/email-otp/verify-email") result = { ok: true, verified: true };
    if (path === "/api/auth/sign-in/email") {
      const payload = await response.json();
      if (payload.twoFactorRedirect === true) result = { ok: true, mfaRequired: true };
    } else if (path === "/api/auth/two-factor/enable") {
      const payload = await response.json();
      if (typeof payload.totpURI !== "string" || !Array.isArray(payload.backupCodes)) return authUnavailable();
      result = { ok: true, totpURI: payload.totpURI, backupCodes: payload.backupCodes };
    } else if (path === "/api/auth/two-factor/verify-totp" || path === "/api/auth/two-factor/verify-backup-code") {
      // Enrollment and challenge completion may rotate the signed cookie.
      const signedSession = cookies.findLast((cookie) => /^(?:__Secure-)?netlore\.session_token=[^;]/.test(cookie));
      if (signedSession) headers.set("Cookie", signedSession.split(";")[0]);
      const active = await auth.api.getSession({ headers });
      if (!active) return authUnavailable();
      await recordMfa(settings.pool, active.session.id, path.endsWith("/verify-totp") ? "totp" : "backup");
    }
    return Response.json(result, { headers: resultHeaders });
  } catch {
    return authUnavailable();
  }
}
