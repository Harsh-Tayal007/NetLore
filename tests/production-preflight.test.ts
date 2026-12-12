import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

const origin = "https://qa.example.com";
const secret = "isolated-preflight-fixture-not-a-live-secret";
const credential = "isolated-preflight-fixture-password";

function preflight(overrides: Record<string, string> = {}) {
  return spawnSync(process.execPath, ["--import", "tsx", "scripts/check-production.ts"], {
    encoding: "utf8",
    timeout: 10_000,
    env: {
      ...process.env,
      APP_ORIGIN: origin,
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: secret,
      DATABASE_URL: `postgresql://netlore_runtime:${credential}@127.0.0.1:1/netlore_preflight_fixture`,
      MIGRATION_DATABASE_URL: "",
      WORKER_DATABASE_URL: "",
      SMTP_HOST: "",
      SMTP_PORT: "",
      SMTP_FROM: "",
      NETLORE_BACKUP_DIR: "package.json",
      NETLORE_CONTACT_EMAIL: "",
      NETLORE_EXTENSION_ORIGIN: "",
      NETLORE_REQUIRE_WORKER: "0",
      NETLORE_NETWORK_TOOLS_ENABLED: "0",
      NETLORE_FETCH_EGRESS_VERIFIED: "0",
      ...overrides,
    },
  });
}

test("preflight rejects a reserved example domain and a file supplied as a backup directory", () => {
  const run = preflight();
  expect(run.status).toBe(1);
  expect(run.stdout).toContain("FAIL Set a real HTTPS APP_ORIGIN");
  expect(run.stdout).toContain("FAIL Configure an accessible, restricted backup directory");
  expect(run.stdout).toContain("PENDING Owner QA");
  expect(run.stdout + run.stderr).not.toContain(secret);
  expect(run.stdout + run.stderr).not.toContain(credential);
});

test("preflight fails on malformed flags and still checks runtime when migration settings are missing", () => {
  const staging = "https://qa.netlore.tools";
  const run = preflight({
    APP_ORIGIN: staging, BETTER_AUTH_URL: staging, NETLORE_REQUIRE_WORKER: "true",
    NETLORE_NETWORK_TOOLS_ENABLED: "false", NETLORE_FETCH_EGRESS_VERIFIED: "1", NETLORE_BACKUP_DIR: "docs",
  });
  expect(run.status).toBe(1);
  expect(run.stdout).toContain("FAIL NETLORE_REQUIRE_WORKER must be 0 or 1");
  expect(run.stdout).toContain("FAIL NETLORE_NETWORK_TOOLS_ENABLED must be 0 or 1");
  expect(run.stdout).toContain("FAIL Reference deployment excludes outbound fetch");
  expect(run.stdout).toContain("FAIL Migration database connection or history");
  expect(run.stdout).toContain("FAIL Runtime database and required worker readiness");
  expect(run.stdout).toContain("PASS Backup directory access");
  expect(run.stdout + run.stderr).not.toContain(credential);
});
