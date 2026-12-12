import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import process from "node:process";
import { URL } from "node:url";
import { Pool } from "pg";

const adminUrl = new URL(process.env.NETLORE_TEST_ADMIN_URL ?? "invalid:");
if (!["postgres:", "postgresql:"].includes(adminUrl.protocol) || adminUrl.hostname !== "127.0.0.1" ||
    adminUrl.pathname !== "/netlore_test_control" || adminUrl.search || adminUrl.hash) {
  throw new Error("Use a dedicated disposable loopback cluster with database netlore_test_control.");
}
const admin = new Pool({ connectionString: adminUrl.href, connectionTimeoutMillis: 3000 });
try {
  const { rows: [scope] } = await admin.query(`SELECT current_database() AS db,
    NOT EXISTS (SELECT FROM pg_database WHERE datname NOT IN ('postgres','template0','template1','netlore_test_control'))
      AS pristine`);
  if (scope.db !== "netlore_test_control" || !scope.pristine) throw new Error("The test cluster must be empty.");
  const roles = ["netlore_migrator", "netlore_runtime", "netlore_worker"];
  const passwords = roles.map(() => randomBytes(24).toString("hex"));
  for (const [index, role] of roles.entries()) {
    await admin.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '${passwords[index]}'`);
  }
  const all = readdirSync("tests").filter((name) => name.endsWith(".db.test.ts"));
  const suites = process.argv.length > 2 ? process.argv.slice(2).map((name) => `${name}.db.test.ts`) : all;
  for (const file of suites) {
    if (!all.includes(file) || !/^[a-z]+\.db\.test\.ts$/.test(file)) throw new Error("Unknown database suite.");
    const database = `netlore_test_${file.split(".")[0]}`;
    for (const name of file === "catalog.db.test.ts" ? [database, database + "_target"] : [database]) {
      await admin.query(`CREATE DATABASE ${name} OWNER netlore_migrator`);
      await admin.query(`REVOKE CONNECT ON DATABASE ${name} FROM PUBLIC`);
      await admin.query(`GRANT CONNECT ON DATABASE ${name} TO netlore_runtime, netlore_worker`);
    }
    const [TEST_DATABASE_URL, TEST_RUNTIME_DATABASE_URL, TEST_WORKER_DATABASE_URL] = roles.map((role, index) => {
      const target = new URL(adminUrl);
      target.username = role;
      target.password = passwords[index];
      target.pathname = database;
      return target.href;
    });
    const run = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", `tests/${file}`], {
      stdio: "inherit", env: { ...process.env, TEST_DATABASE_URL, TEST_RUNTIME_DATABASE_URL, TEST_WORKER_DATABASE_URL },
    });
    if (run.status !== 0) process.exitCode = 1;
  }
} finally {
  await admin.end();
}
