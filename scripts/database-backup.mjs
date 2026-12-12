import { spawnSync } from "node:child_process";
import console from "node:console";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import process from "node:process";

const archiveName = "database.dump";
const manifestName = "manifest.json";

function pg(name, args) {
  const executable = process.env.NETLORE_PG_BIN
    ? join(resolve(process.env.NETLORE_PG_BIN), name + (process.platform === "win32" ? ".exe" : ""))
    : name;
  const result = spawnSync(executable, args, { stdio: "ignore" });
  if (result.status !== 0) throw new Error(`${name} failed. Check PostgreSQL tools, privileges and connection settings.`);
}

async function digest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function verify(directory) {
  const archive = join(directory, archiveName);
  const manifest = JSON.parse(await readFile(join(directory, manifestName), "utf8"));
  if (manifest.version !== 1 || manifest.archive !== archiveName || !/^[a-f0-9]{64}$/.test(manifest.sha256) ||
      (await stat(archive)).size !== manifest.bytes || await digest(archive) !== manifest.sha256) {
    throw new Error("Backup manifest and archive do not match.");
  }
  pg("pg_restore", ["--list", archive]);
}

async function backup(root) {
  if (!process.env.PGDATABASE || !process.env.PGUSER) throw new Error("Set PGDATABASE and PGUSER explicitly.");
  const createdAt = new Date().toISOString();
  const name = "netlore-" + createdAt.replace(/[:.]/g, "-");
  const staging = join(root, name + ".incomplete");
  await mkdir(staging, { mode: 0o700 });
  const archive = join(staging, archiveName);
  pg("pg_dump", ["--no-password", "--format=custom", "--file", archive]);
  await writeFile(join(staging, manifestName), JSON.stringify({
    version: 1, createdAt, archive: archiveName, bytes: (await stat(archive)).size, sha256: await digest(archive),
  }) + "\n", { mode: 0o600, flag: "wx" });
  await verify(staging);
  await rename(staging, join(root, name));
  return name;
}

try {
  const [operation, path] = process.argv.slice(2);
  if (!path || !["create", "verify"].includes(operation)) throw new Error("Usage: database-backup.mjs <create|verify> <directory>");
  if (operation === "create") console.log("Backup verified and written:", await backup(resolve(path)));
  else {
    await verify(resolve(path));
    console.log("Backup checksum and archive catalog verified.");
  }
} catch (error) {
  console.error(error instanceof Error && error.constructor === Error ? error.message : "Backup could not be created or verified.");
  process.exitCode = 1;
}
