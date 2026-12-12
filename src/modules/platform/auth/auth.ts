import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins/email-otp";
import { twoFactor } from "better-auth/plugins/two-factor";
import type { Pool } from "pg";
import { maxPasswordLength, minPasswordLength } from "./limits";

type ResetSender = (mail: { email: string; link: string }) => Promise<void>;

export type AuthSettings = {
  origin: string;
  secret: string;
  registrationOpen: boolean;
  sendReset?: ResetSender;
  sendVerification?: (mail: { email: string; code: string }) => Promise<void>;
  background?: (work: Promise<unknown>) => void;
};

export function createAuth(pool: Pool, settings: AuthSettings) {
  return betterAuth({
    appName: "NetLore",
    baseURL: settings.origin,
    secret: settings.secret,
    database: pool,
    user: {
      modelName: "auth_user",
      fields: { emailVerified: "email_verified", createdAt: "created_at", updatedAt: "updated_at" },
    },
    session: {
      modelName: "auth_session",
      fields: {
        expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at",
        ipAddress: "ip_address", userAgent: "user_agent", userId: "user_id",
      },
      cookieCache: { enabled: false },
    },
    account: {
      modelName: "auth_account",
      fields: {
        accountId: "account_id", providerId: "provider_id", userId: "user_id",
        accessToken: "access_token", refreshToken: "refresh_token", idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at", refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at", updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "auth_verification",
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
      storeIdentifier: "hashed",
    },
    plugins: [twoFactor({
      issuer: "NetLore",
      twoFactorTable: "auth_two_factor",
      schema: {
        user: { fields: { twoFactorEnabled: "two_factor_enabled" } },
        twoFactor: { fields: {
          userId: "user_id", backupCodes: "backup_codes",
          failedVerificationCount: "failed_verification_count", lockedUntil: "locked_until",
        } },
      },
    }), emailOTP({
      disableSignUp: true,
      otpLength: 6,
      expiresIn: 300,
      allowedAttempts: 3,
      storeOTP: { hash: async (code) => createHmac("sha256", settings.secret).update("email-otp:").update(code).digest("hex") },
      async sendVerificationOTP({ email, otp, type }) {
        if (type === "email-verification") await settings.sendVerification?.({ email, code: otp });
      },
    })],
    trustedOrigins: [settings.origin],
    telemetry: { enabled: false },
    logger: { disabled: true },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !settings.registrationOpen,
      minPasswordLength,
      maxPasswordLength,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 15 * 60,
      sendResetPassword: settings.sendReset && (async ({ user, token }) => {
        const url = new URL("/reset-password", settings.origin);
        // Keep the recovery token in the fragment, which never reaches HTTP logs.
        url.hash = new URLSearchParams({ token }).toString();
        await settings.sendReset?.({ email: user.email, link: url.href });
      }),
    },
    advanced: {
      cookiePrefix: "netlore",
      useSecureCookies: new URL(settings.origin).protocol === "https:",
      ipAddress: { ipAddressHeaders: ["x-netlore-rate-ip"] },
      backgroundTasks: settings.background ? { handler: settings.background } : undefined,
    },
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 30,
      customRules: {
        "/sign-in/email": { window: 60, max: 8 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 5 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
  });
}
