import { z } from "zod";

export const runtimeRole = "netlore_runtime";
export const migrationRole = "netlore_migrator";

export function databaseUrl(value: string | undefined, role: string) {
  const parsed = z.url().safeParse(value);
  if (!parsed.success) throw new Error("A valid PostgreSQL connection URL is required.");
  const url = new URL(parsed.data);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.username !== role ||
    !url.hostname ||
    url.pathname.length < 2 ||
    [...url.searchParams.keys()].some((key) =>
      ["user", "options", "host", "hostaddr", "port", "database", "dbname", "password", "service"].includes(key.toLowerCase()))
  ) {
    throw new Error(`Use a PostgreSQL URL for the ${role} role and a dedicated database.`);
  }
  return parsed.data;
}

const environment = z.object({
  APP_ORIGIN: z.url(),
  BETTER_AUTH_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  LOCAL_AUTH_ENABLED: z.enum(["true", "false"]).optional(),
  SMTP_HOST: z.literal("127.0.0.1").optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_FROM: z.email().optional(),
});

export function loadRuntimeConfig(env: Record<string, string | undefined>) {
  if (env.NODE_ENV === "development" && !env.DATABASE_URL && !env.BETTER_AUTH_SECRET) return null;

  const parsed = environment.safeParse({
    ...env,
    SMTP_HOST: env.SMTP_HOST || undefined,
    SMTP_PORT: env.SMTP_PORT || undefined,
    SMTP_FROM: env.SMTP_FROM || undefined,
  });
  if (!parsed.success) throw new Error("NetLore authentication environment is invalid. Check the required settings in .env.example.");
  const settings = parsed.data;
  const origin = new URL(settings.APP_ORIGIN);
  const loopback = origin.hostname === "127.0.0.1" || origin.hostname === "localhost";
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.origin !== settings.APP_ORIGIN ||
    settings.BETTER_AUTH_URL !== origin.origin ||
    (env.NODE_ENV === "production" && origin.protocol !== "https:")
  ) {
    throw new Error("APP_ORIGIN and BETTER_AUTH_URL must match exactly. Production requires an HTTPS origin.");
  }
  if (env.NODE_ENV === "production" &&
      (new Set(settings.BETTER_AUTH_SECRET).size < 12 || /^(change[ _-]?me|replace[ _-]?me|your[ _-]?secret|placeholder)/i.test(settings.BETTER_AUTH_SECRET))) {
    throw new Error("Production requires a randomly generated BETTER_AUTH_SECRET.");
  }

  const registrationOpen = env.NODE_ENV === "development" && loopback && settings.LOCAL_AUTH_ENABLED === "true";
  const { SMTP_HOST: host, SMTP_PORT: port, SMTP_FROM: from } = settings;
  if ([host, port, from].some(Boolean) && !(host && port && from)) {
    throw new Error("Set all three local SMTP settings together.");
  }

  return {
    database: databaseUrl(env.DATABASE_URL, runtimeRole),
    origin: origin.origin,
    secret: settings.BETTER_AUTH_SECRET,
    registrationOpen,
    smtp: registrationOpen && host && port && from ? { host, port, from } : undefined,
  };
}
