import { z } from "zod";
import { maxNameLength, maxPasswordLength, minPasswordLength } from "./limits";

const email = z.email().max(254).transform((value) => value.toLowerCase());
const newPassword = z.string().min(minPasswordLength).max(maxPasswordLength);
const password = z.string().min(1).max(maxPasswordLength);

export const authInputs = {
  "/api/auth/sign-up/email": z.strictObject({
    name: z.string().trim().min(1).max(maxNameLength),
    email,
    password: newPassword,
  }),
  "/api/auth/sign-in/email": z.strictObject({
    email,
    password: z.string().min(1).max(maxPasswordLength),
  }),
  "/api/auth/sign-out": z.strictObject({}),
  "/api/auth/request-password-reset": z.strictObject({ email }),
  "/api/auth/reset-password": z.strictObject({
    newPassword,
    token: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  }),
  "/api/auth/email-otp/send-verification-otp": z.strictObject({}),
  "/api/auth/email-otp/verify-email": z.strictObject({ code: z.string().regex(/^\d{6}$/) }),
  "/api/auth/two-factor/enable": z.strictObject({ password }),
  "/api/auth/two-factor/disable": z.strictObject({ password }),
  "/api/auth/two-factor/verify-totp": z.strictObject({ code: z.string().regex(/^\d{6}$/) }),
  "/api/auth/two-factor/verify-backup-code": z.strictObject({ code: z.string().regex(/^[A-Za-z0-9-]{8,32}$/) }),
};
