import { afterEach, expect, test, vi } from "vitest";
import { databaseUrl, loadRuntimeConfig } from "../src/modules/platform/auth/config";
import { POST } from "../worker/api/maintenance";
import deployment from "../worker/vercel.json";
import { handleImport } from "../src/modules/library/transfer-requests";
import { transferMiB } from "../src/modules/library/transfer-data";

afterEach(() => vi.unstubAllEnvs());
const host = "ep-test.us-east-2.aws.neon.tech";
const url = (role: string) => "postgresql://" + role + ":fixture@" + host + "/netlore?sslmode=verify-full";
const pooled = (role: string) => url(role).replace("ep-test.", "ep-test-pooler.");
const origin = "https://private.vercel.app";

test("only verified pooled runtime credentials are accepted by the Vercel web project", () => {
  const env = { VERCEL: "1", NODE_ENV: "production", LOCAL_AUTH_ENABLED: "true", APP_ORIGIN: origin,
    BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "non-secret-test-value-for-auth-config-123456",
    DATABASE_URL: pooled("netlore_runtime") };
  expect(loadRuntimeConfig(env)?.registrationOpen).toBe(false);
  for (const extra of [{ DATABASE_URL: url("netlore_runtime") }, { WORKER_DATABASE_URL: url("netlore_worker") },
    { DATABASE_URL: env.DATABASE_URL.replace("verify-full", "require") }, { NETLORE_NETWORK_TOOLS_ENABLED: "1" },
    { DATABASE_URL: env.DATABASE_URL + "&ssl=false" }, { BETTER_AUTH_URL: "https://other.vercel.app" }]) {
    expect(() => loadRuntimeConfig({...env, ...extra})).toThrow();
  }
  for (const role of ["netlore_migrator","netlore_worker"]) {
    expect(databaseUrl(url(role), role)).toBe(url(role));
    expect(() => databaseUrl(pooled(role), role)).toThrow();
  }
});

test("private production schedule only, no public path or anonymous run", async () => {
  expect(deployment.functions["api/maintenance.ts"].experimentalTriggers).toEqual([{ type: "schedule/v1beta" }]);
  expect(deployment.schedules.maintenance).toEqual({ schedule: "0 * * * *", function: "api/maintenance" });
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NETLORE_WORKER_MODE", "scheduled");
  expect((await POST(new Request(origin, {method:"POST"}))).status).toBe(403);
});

test("Vercel rejects oversized uploads before parsing, self-hosted limit unchanged", async () => {
  vi.stubEnv("VERCEL", "1");
  const request = new Request(origin, {method:"POST", headers: { origin, "content-type":"application/octet-stream",
    "x-netlore-format":"json", "content-length":String(4 * 1024 * 1024 + 1) }});
  const runtime = {origin, auth:{api:{getSession:async()=>({user:{id:"fixture"}})}}};
  expect((await handleImport(request, runtime as unknown as Parameters<typeof handleImport>[1])).status).toBe(413);
  vi.stubEnv("VERCEL", undefined);
  expect(transferMiB()).toBe(5);
});
