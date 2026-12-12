import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import process from "node:process";
import { parseEnv } from "node:util";
import { URL } from "node:url";
import console from "node:console";

const mode = process.argv[2];
const loopback = new Set(["127.0.0.1", "localhost"]);

export function readEnvironment(files) {
  return Object.assign({}, ...files.map((file) => existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {}), process.env);
}

export function requireLocalDatabase(value, role) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`Set a valid local database URL for ${role}.`); }
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !loopback.has(url.hostname) ||
    url.username !== role || !url.password || !/^\/[-a-zA-Z0-9_]+$/.test(url.pathname) || url.search || url.hash) {
    throw new Error(`Use a loopback PostgreSQL connection with the dedicated ${role} role.`);
  }
  return { database: url.pathname, port: Number(url.port || 5432), connectionString: url.href };
}

export function localSettings({ worker = false, migrate = false } = {}) {
  const env = readEnvironment([".env", ".env.development", ".env.local", ".env.development.local"]);
  if (process.env.NODE_ENV && process.env.NODE_ENV !== "development") throw new Error("This command requires a development environment.");
  const runtime = requireLocalDatabase(env.DATABASE_URL, "netlore_runtime");
  let origin;
  try { origin = new URL(env.APP_ORIGIN); } catch { throw new Error("Set a valid loopback APP_ORIGIN."); }
  if (!loopback.has(origin.hostname) || origin.protocol !== "http:" || origin.href !== origin.origin + "/" ||
    new URL(env.BETTER_AUTH_URL ?? "invalid:").href !== origin.href || !env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error("Use matching loopback APP_ORIGIN and BETTER_AUTH_URL values and a generated local auth secret.");
  }
  function sameDatabase(value, role) {
    const target = requireLocalDatabase(value, role);
    if (target.port !== runtime.port || target.database !== runtime.database) {
      throw new Error(`Runtime and ${role} URLs must address the same local PostgreSQL instance and database.`);
    }
    return target.connectionString;
  }
  return {
    port: runtime.port,
    appPort: Number(origin.port || 80),
    migrationUrl: migrate ? sameDatabase(readEnvironment([".env.migrate.local"]).MIGRATION_DATABASE_URL, "netlore_migrator") : undefined,
    workerUrl: worker ? sameDatabase(readEnvironment([".env.worker.local"]).WORKER_DATABASE_URL, "netlore_worker") : undefined,
  };
}

function main() {
  if (mode === "setup") {
    const runtime = [
      "APP_ORIGIN=http://127.0.0.1:3000", "BETTER_AUTH_URL=http://127.0.0.1:3000",
      "BETTER_AUTH_SECRET=" + randomBytes(32).toString("base64url"),
      "DATABASE_URL=", "LOCAL_AUTH_ENABLED=false", "",
    ].join("\n");
    for (const [file, data] of [[".env.local", runtime], [".env.migrate.local", "MIGRATION_DATABASE_URL=\n"]]) {
      try { writeFileSync(file, data, { flag:"wx", mode:0o600 }); console.log(`Created ${file}.`); }
      catch (error) { if (error.code !== "EEXIST") throw error; console.log(`Kept existing ${file}.`); }
    }
    console.log("See docs/local-development.md to provision the database roles and fill the separate connection URLs.");
  } else {
    if (!["runtime", "migration", "worker"].includes(mode)) throw new Error("Choose setup, runtime, migration, or worker.");
    const { port, appPort } = localSettings({ worker: mode === "worker", migrate: mode === "migration" });
    console.log(JSON.stringify({ port, appPort }));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { main(); }
  catch (error) {
    console.error(error instanceof TypeError ? "Check the local environment URL format." : error.message);
    process.exitCode = 1;
  }
}
