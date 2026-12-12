import { spawnSync } from "node:child_process";
import { realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

export async function verifyImportBackup(path: string, database: string) {
  const directory = await realpath(path).catch(() => {
    throw new Error("Set the path to a verified local backup folder.");
  });
  const fromRepo = relative(await realpath("."), directory);
  if (fromRepo === "" || (!isAbsolute(fromRepo) && fromRepo !== ".." && !fromRepo.startsWith(".." + sep))) {
    throw new Error("Use a private backup folder outside the repository.");
  }
  const verified = spawnSync(process.execPath, ["scripts/database-backup.mjs", "verify", directory], { stdio: "ignore" });
  if (verified.status !== 0) throw new Error("The backup checksum or archive check failed.");
  const binary = process.platform === "win32" ? "pg_restore.exe" : "pg_restore";
  const restore = process.env.NETLORE_PG_BIN ? join(process.env.NETLORE_PG_BIN, binary) : binary;
  const catalog = spawnSync(restore, ["--list", join(directory, "database.dump")], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  if (catalog.status !== 0 || /^;\s+dbname:\s+([^\r\n]+)$/m.exec(catalog.stdout)?.[1]?.trim() !== database) {
    throw new Error("The backup does not identify the configured local database.");
  }
}
