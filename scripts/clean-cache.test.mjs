import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { inspectCache } from "./clean-cache.mjs";

test("cache inspection preserves locks, running fixtures, and retained backups", (context) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "netlore-cache-test-")));
  context.after(() => rmSync(root, { recursive: true }));
  mkdirSync(join(root, ".next", "cache"), { recursive: true });
  writeFileSync(join(root, ".next", "lock"), "");
  for (const [id, extra] of [["1", null], ["2", "backup"], ["3", "data/postmaster.pid"]]) {
    const path = join(root, "out", `phase7-pg-${id.repeat(32)}`);
    mkdirSync(join(path, "data"), { recursive: true });
    writeFileSync(join(path, "data", "PG_VERSION"), "17");
    writeFileSync(join(path, "postgres.log"), "database system is shut down\n");
    if (extra) writeFileSync(join(path, extra), "");
  }
  const report = inspectCache(root, false);
  assert.deepEqual(report.targets.map(({ path }) => path), [join(root, "out", `phase7-pg-${"1".repeat(32)}`)]);
  assert.equal(report.skipped.length, 3);
});
