import { expect, test } from "vitest";
import { loadRuntimeConfig } from "../src/modules/platform/auth/config";
import { authInputs } from "../src/modules/platform/auth/input";

const local = {
  NODE_ENV: "development",
  APP_ORIGIN: "http://127.0.0.1:3000",
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
  BETTER_AUTH_SECRET: "unit-test-only-password-secret-value",
  DATABASE_URL: "postgres://netlore_runtime:fixture@127.0.0.1/netlore",
};

test("registration is closed by default and only enabled on a local development origin", () => {
  expect(loadRuntimeConfig(local)?.registrationOpen).toBe(false);
  expect(loadRuntimeConfig({ ...local, LOCAL_AUTH_ENABLED: "true" })?.registrationOpen).toBe(true);
  const origin = "https://netlore.example";
  const production = { ...local, NODE_ENV: "production", APP_ORIGIN: origin, BETTER_AUTH_URL: origin, LOCAL_AUTH_ENABLED: "true" };
  expect(loadRuntimeConfig(production)?.registrationOpen).toBe(false);
  expect(loadRuntimeConfig(production)?.smtp).toBeUndefined();
  expect(() => loadRuntimeConfig({ ...local, NODE_ENV: "production" })).toThrow(/HTTPS/);
  expect(() => loadRuntimeConfig({ ...production, BETTER_AUTH_SECRET: "changeme-abcdefghijklmnopqrstuvwxyz1234" }))
    .toThrow(/randomly generated/);
  expect(() => loadRuntimeConfig({ ...production, BETTER_AUTH_SECRET: "A".repeat(43) })).toThrow(/randomly generated/);
});

test("configuration rejects alternate origins, migration credentials, and nonlocal SMTP", () => {
  expect(() => loadRuntimeConfig({ ...local, BETTER_AUTH_URL: "https://other.example" })).toThrow(/match/);
  expect(() => loadRuntimeConfig({ ...local, DATABASE_URL: local.DATABASE_URL.replace("netlore_runtime", "netlore_migrator") }))
    .toThrow(/netlore_runtime/);
  expect(() => loadRuntimeConfig({ ...local, DATABASE_URL: local.DATABASE_URL + "?%68ost=another-host" }))
    .toThrow(/dedicated database/);
  expect(() => loadRuntimeConfig({ ...local, SMTP_HOST: "smtp.example" })).toThrow(/environment is invalid/);
  expect(() => loadRuntimeConfig({ ...local, SMTP_PORT: "1025" })).toThrow(/SMTP settings/);
  expect(loadRuntimeConfig({
    ...local, LOCAL_AUTH_ENABLED: "true", SMTP_HOST: "127.0.0.1", SMTP_PORT: "1025", SMTP_FROM: "dev@netlore.example",
  })?.smtp).toMatchObject({ host: "127.0.0.1", port: 1025 });
});

test("signup validates bounded fields and does not accept identity or role data", () => {
  const signup = authInputs["/api/auth/sign-up/email"];
  const body = { email: "LOCAL@example.com", name: " Local ", password: "local-fixture-password" };
  expect(signup.parse(body)).toEqual({ ...body, name: "Local", email: "local@example.com" });
  expect(signup.safeParse({ ...body, role: "owner" }).success).toBe(false);
  expect(signup.safeParse({ ...body, password: "short" }).success).toBe(false);
  expect(signup.safeParse({ ...body, password: "x".repeat(129) }).success).toBe(false);
});
