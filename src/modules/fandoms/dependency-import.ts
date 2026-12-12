import type { BulkModule } from "./bulk-content";

export const dependencyBatchLimit = 50;
export const dependencyRunLimit = 6;

type ProgressRow = {
  id: string; title: string; module: BulkModule; state: string; detail?: string;
};

export function dependencyImportPlan(rows: readonly ProgressRow[]) {
  const ready = rows.filter((row) => row.state === "ready");
  return {
    ready: ready.map(({ id, title, module }) => ({ id, title, module })),
    drafts: rows.filter((row) => row.state === "draft").length,
    waiting: rows.filter((row) => row.state === "pending").length,
    excluded: rows.filter((row) => row.state === "skipped").length,
    conflicts: rows.filter((row) => row.state === "conflict").length,
  };
}

export function nextDependencyBatch(plan: ReturnType<typeof dependencyImportPlan>, unattempted: ReadonlySet<string>) {
  return plan.ready.filter(({ id }) => unattempted.has(id)).slice(0, dependencyBatchLimit).map(({ id }) => id);
}
