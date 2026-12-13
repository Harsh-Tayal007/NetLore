import { expect, test, vi } from "vitest";
import { prepareDatabase } from "../scripts/prepare-database";
import { migrationPlan, readMigrations } from "../src/db/migrations";
import { emptyTestDatabase } from "./support/postgres";

test("managed startup stops on drift or backup failure, upgrades once and repairs only missing grants", async () => {
  const { ddl, runtime } = await emptyTestDatabase();
  await runtime.end();
  const backup = vi.fn(async () => {});
  try {
    const [first] = await readMigrations();
    expect((await migrationPlan(ddl)).empty).toBe(true);
    await ddl.query(first.sql);
    await expect(prepareDatabase(ddl, backup)).rejects.toThrow("history is missing");
    await ddl.query(`CREATE TABLE public.netlore_migration (version text PRIMARY KEY,
      checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    await ddl.query("INSERT INTO public.netlore_migration(version,checksum) VALUES ($1,'changed')", [first.version]);
    await expect(prepareDatabase(ddl, backup)).rejects.toThrow("history differs");
    await ddl.query("UPDATE public.netlore_migration SET checksum=$1", [first.checksum]);
    expect(await prepareDatabase(ddl, backup, true)).toMatchObject({ applied: 1, grants: null });
    expect(backup).not.toHaveBeenCalled();
    backup.mockRejectedValueOnce(new Error("backup failed"));
    await expect(prepareDatabase(ddl, backup)).rejects.toThrow("backup failed");
    expect((await migrationPlan(ddl)).applied).toBe(1);
    expect(await prepareDatabase(ddl, backup)).toMatchObject({ pending: 0, refreshed: true });
    expect(await prepareDatabase(ddl, backup)).toMatchObject({ pending: 0, refreshed: false });
    await ddl.query("REVOKE EXECUTE ON FUNCTION netlore_jobs.end_worker(uuid,boolean) FROM netlore_worker");
    expect((await prepareDatabase(ddl, backup, true)).grants).toBe(false);
    expect(await prepareDatabase(ddl, backup)).toMatchObject({ refreshed: true, grants: true });
    expect(backup).toHaveBeenCalledTimes(2);
  } finally { await ddl.end(); }
}, 30_000);
