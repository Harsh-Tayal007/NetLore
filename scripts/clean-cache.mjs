import { spawnSync } from "node:child_process";
import console from "node:console";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const buildCaches = [".next/cache", ".next/dev/cache", ".next-production/cache"];

function localDirectory(root, path) {
  const place = resolve(root, path);
  const within = relative(root, place);
  if (!within || within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) throw new Error("path is outside the project");
  let current = place;
  while (current !== root) {
    const info = lstatSync(current);
    if (info.isSymbolicLink() || !info.isDirectory() || realpathSync(current) !== current) {
      throw new Error("path contains a link or is not a local directory");
    }
    current = dirname(current);
  }
  return place;
}

function bytes(directory) {
  return readdirSync(directory, { withFileTypes: true }).reduce((total, entry) => {
    const path = join(directory, entry.name);
    const info = lstatSync(path);
    if (info.isSymbolicLink() || (info.isDirectory() && realpathSync(path) !== path)) throw new Error("contains a link");
    return total + (info.isDirectory() ? bytes(path) : info.size);
  }, 0);
}

function stoppedLegacyCluster(path) {
  const names = readdirSync(path).sort();
  if (names.join(",") !== "data,postgres.log") throw new Error("contains retained backup or additional files");
  if (!existsSync(join(path, "data", "PG_VERSION")) || existsSync(join(path, "data", "postmaster.pid"))) {
    throw new Error("cluster is in use or its provenance could not be verified");
  }
  const log = join(path, "postgres.log");
  const info = lstatSync(log);
  if (!info.isFile() || info.size > 1024 * 1024 || !readFileSync(log, "utf8").trimEnd().endsWith("database system is shut down")) {
    throw new Error("shutdown was not confirmed");
  }
}

function nextBuildInUse() {
  const windows = process.platform === "win32";
  const result = spawnSync(windows ? "powershell.exe" : "ps", windows
    ? ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Select-Object -ExpandProperty CommandLine"]
    : ["-eo", "args"], { encoding: "utf8", timeout: 6000, windowsHide: true });
  return result.status !== 0 || /next-server|next[\\/]dist[\\/]|\bnext\s+(?:dev|start|build|typegen)\b/i.test(result.stdout ?? "");
}

export function inspectCache(rootPath, nextBusy = true) {
  const root = realpathSync(rootPath);
  const targets = [];
  const skipped = [];
  function add(path, check, busy = false) {
    const absolute = join(root, path);
    try {
      lstatSync(absolute);
      if (busy) throw new Error("Next.js is active or its process could not be verified");
      const exact = localDirectory(root, path);
      check?.(exact);
      targets.push({ path: exact, bytes: bytes(exact) });
    } catch (error) {
      if (error.code !== "ENOENT") skipped.push({ path: absolute, reason: error.message });
    }
  }
  const busy = nextBusy || [".next/lock", ".next/dev/lock", ".next-production/lock"].some((path) => existsSync(join(root, path)));
  for (const path of buildCaches) add(path, undefined, busy);
  const out = join(root, "out");
  if (existsSync(out)) {
    try {
      for (const name of readdirSync(localDirectory(root, "out")).filter((name) => /^phase7-pg-[a-f0-9]{32}$/.test(name))) {
        add(join("out", name), stoppedLegacyCluster);
      }
    } catch (error) {
      skipped.push({ path: out, reason: error.message });
    }
  }
  return { targets, skipped };
}

function main(args) {
  if (args.length > 1 || (args.length && args[0] !== "--apply")) throw new Error("Use npm run clean:cache [-- --apply]");
  const apply = args[0] === "--apply";
  const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
  const report = inspectCache(root, nextBuildInUse());
  for (const item of report.skipped) console.log(`Preserved ${item.path} (${item.reason})`);
  for (const item of report.targets) console.log(`${item.bytes} bytes  ${item.path}`);
  if (!apply) {
    console.log(`Dry run. ${report.targets.reduce((total, item) => total + item.bytes, 0)} logical bytes eligible.`);
    return;
  }
  let reclaimed = 0;
  for (const item of report.targets) {
    try {
      const path = localDirectory(root, relative(root, item.path));
      if (path.startsWith(join(root, "out") + sep)) stoppedLegacyCluster(path);
      else if (nextBuildInUse() || [".next/lock", ".next/dev/lock", ".next-production/lock"].some((lock) => existsSync(join(root, lock)))) {
        throw new Error("Next.js is active or its process could not be verified");
      }
      const before = bytes(path);
      try { rmSync(path, { recursive: true }); }
      finally { reclaimed += before - (existsSync(path) ? bytes(path) : 0); }
    } catch (error) {
      process.exitCode = 1;
      console.error(`Could not fully clean ${item.path} (${error.code ?? error.message})`);
    }
  }
  console.log(`Reclaimed ${reclaimed} logical bytes.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
