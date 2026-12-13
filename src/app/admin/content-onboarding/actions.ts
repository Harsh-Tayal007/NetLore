"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { editorialNoteInput } from "../../../modules/editorial/input";
import { bulkBatchId, bulkSelections, runBulkContent } from "../../../modules/fandoms/bulk-content";
import { dependencyBatchLimit, dependencyImportPlan } from "../../../modules/fandoms/dependency-import";
import { loadBulkReview, reviewBulkSelection } from "../../../modules/fandoms/bulk-review";
import { readInitialContent } from "../../../modules/fandoms/initial-content";
import { verifyImportBackup } from "../../../modules/fandoms/verify-import-backup";
import { staffSession } from "../session";
import { canManagePlatform } from "../staff-links";
import type { OnboardingResult } from "./forms";

const path = "/admin/content-onboarding";

async function authorizedStaff() {
  const request = await headers();
  const staff = await staffSession(request);
  return staff.state === "ready" && canManagePlatform(staff.role) && request.get("origin") === staff.settings.origin
    ? staff : null;
}

async function importBackupError(origin: string) {
  const backup = process.env.NETLORE_EDITORIAL_BACKUP_DIR;
  const database = new URL(process.env.DATABASE_URL ?? "invalid:");
  const local = ["127.0.0.1", "localhost"];
  if (!backup || !local.includes(new URL(origin).hostname) || !local.includes(database.hostname) ||
    database.username !== "netlore_runtime" || database.search || database.hash) {
    return "Configure a verified local backup before importing.";
  }
  try {
    await verifyImportBackup(backup, decodeURIComponent(database.pathname.slice(1)));
  } catch {
    return "Backup verification failed. Check the configured backup and PostgreSQL client tools.";
  }
}

function importFailure(error: unknown) {
  return error instanceof Error && error.message === "Staff import batch limit reached or authorization changed."
    ? "The staff import limit was reached or your access changed. Resume when your session and import allowance are available."
    : "Import did not commit. Reopen the plan and try again.";
}

function refreshImports() {
  revalidatePath(path);
  revalidatePath("/admin/content");
}

export async function changePublicationPolicy(form: FormData) {
  const staff = await authorizedStaff();
  const mode = form.get("policy");
  if (!staff || staff.role !== "owner" || (mode !== "trusted" && mode !== "independent")) return;
  const target = new URL("/admin/content", staff.settings.origin);
  const previous = form.get("returnTo");
  if (typeof previous === "string" && previous.startsWith("/admin/content?")) target.search = previous.slice("/admin/content".length);
  const result = await staff.settings.pool.query<{ outcome: string }>(
    "SELECT public.set_editorial_publication_policy($1,$2) AS outcome", [staff.sessionId, mode === "trusted"]).catch(() => null);
  target.searchParams.set("policy", result?.rows[0]?.outcome ?? "unavailable");
  revalidatePath("/admin", "layout");
  redirect(target.pathname + target.search);
}

export async function previewManifestImport(batchId: string, value: string) {
  const staff = await authorizedStaff();
  const batch = readInitialContent();
  const selection = bulkSelections.find((item) => item === value);
  if (!staff || !selection || batchId !== bulkBatchId(batch)) return null;
  try {
    const result = await runBulkContent(staff.settings.pool, staff.sessionId, batch, { selection });
    return { counts: result.counts, issues: result.rows.filter(({ state }) => ["conflict", "pending", "skipped"].includes(state))
      .slice(0, 12).map(({ id, title, detail }) => ({ id, title, detail })) };
  } catch { return null; }
}

export async function validateManifestPublication(batchId: string, ids: string[]) {
  const staff = await authorizedStaff();
  const batch = readInitialContent();
  if (!staff || batchId !== bulkBatchId(batch) || !Array.isArray(ids) || !ids.length || ids.length > 25 ||
    !ids.every((id) => typeof id === "string" && id.length <= 240)) return null;
  try {
    const { pool } = staff.settings;
    const { rows } = await runBulkContent(pool, staff.sessionId, batch, { selection: "all" });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return await Promise.all([...new Set(ids)].map(async (value) => {
      const [id, token] = value.split("|");
      const row = byId.get(id);
      const current = row ? await loadBulkReview(pool, staff.sessionId, row) : null;
      return { value, title: current?.title ?? row?.title ?? id, eligible: !!current && current.token === token && current.eligible,
        reasonRequired: current?.reasonRequired ?? false,
        detail: current && current.token === token ? current.detail : "The draft changed. Refresh and review its current revision." };
    }));
  } catch { return null; }
}

export async function importManifestBatch(_previous: OnboardingResult, form: FormData): Promise<OnboardingResult> {
  const staff = await authorizedStaff();
  if (!staff) return { message: "An owner or administrator session is required." };
  const batch = readInitialContent();
  const selection = bulkSelections.find((value) => value === form.get("selection"));
  const amount = Number(form.get("limit"));
  if (!selection || form.get("batch") !== bulkBatchId(batch) || form.get("confirm") !== "yes" ||
    !Number.isInteger(amount) || amount < 1 || amount > dependencyBatchLimit) return { message: "Select a batch and confirm the draft import." };
  const backupError = await importBackupError(staff.settings.origin);
  if (backupError) return { message: backupError };
  try {
    const receipt = await runBulkContent(staff.settings.pool, staff.sessionId, batch,
      { selection, apply: true, limit: amount, staffBatch: bulkBatchId(batch) });
    refreshImports();
    return { message: `${receipt.counts.created} created · ${receipt.counts.pending} pending · ${receipt.counts.skipped} skipped · ${receipt.counts.conflict} conflicts`,
      details: receipt.rows.filter((row) => row.state === "created" || row.state === "conflict" || row.state === "skipped")
        .map((row) => ({ id: row.id, title: row.title, status: row.detail ?? row.state })) };
  } catch (error) {
    return { message: importFailure(error) };
  }
}

export async function previewEligibleDependencies(batchId: string) {
  const staff = await authorizedStaff();
  if (!staff) return null;
  const batch = readInitialContent();
  if (batchId !== bulkBatchId(batch)) return null;
  const plan = await runBulkContent(staff.settings.pool, staff.sessionId, batch, { selection: "eligible-dependencies" }).catch(() => null);
  return plan ? dependencyImportPlan(plan.rows) : null;
}

export async function processDependencyBatch(batchId: string, ids: string[], confirmed: boolean) {
  const staff = await authorizedStaff();
  if (!staff) return { error: "An owner or administrator session is required." };
  const batch = readInitialContent();
  if (confirmed !== true || batchId !== bulkBatchId(batch) || !Array.isArray(ids) || ids.length < 1 ||
    ids.length > dependencyBatchLimit || new Set(ids).size !== ids.length ||
    !ids.every((id) => typeof id === "string" && id.length <= 240)) {
    return { error: "The confirmed selection is no longer valid. Reopen the current import plan." };
  }
  const backupError = await importBackupError(staff.settings.origin);
  if (backupError) return { error: backupError };

  const { pool } = staff.settings;
  const selection = "eligible-dependencies";
  const attempt = await runBulkContent(pool, staff.sessionId, batch, {
    selection, apply: true, ids, limit: ids.length, staffBatch: batchId,
  }).then((receipt) => ({ receipt }), (error: unknown) => ({ error: importFailure(error) }));
  if ("error" in attempt) return { error: attempt.error };
  refreshImports();
  const refreshed = await runBulkContent(pool, staff.sessionId, batch, { selection }).catch(() => null);
  return {
    records: attempt.receipt.rows.map(({ id, title, state, detail }) => ({ id, title, state, detail })),
    plan: refreshed ? dependencyImportPlan(refreshed.rows) : null,
  };
}

export async function publishManifestSelection(_previous: OnboardingResult, form: FormData): Promise<OnboardingResult> {
  const staff = await authorizedStaff();
  if (!staff) return { message: "An owner or administrator session is required." };
  const batch = readInitialContent();
  const ids = form.getAll("selected");
  const note = editorialNoteInput.safeParse(form.get("reason") ?? "");
  if (form.get("confirm") !== "yes" || form.get("batch") !== bulkBatchId(batch) || !ids.length || ids.length > 25 ||
    !ids.every((id): id is string => typeof id === "string" && id.length <= 240) ||
    !note.success) {
    return { message: "Select up to 25 drafts and confirm publication. An editorial note can contain up to 500 characters." };
  }
  try {
    const { rows } = await runBulkContent(staff.settings.pool, staff.sessionId, batch, { selection: "all" });
    const details = await reviewBulkSelection(staff.settings.pool, staff.sessionId, rows, ids, note.data);
    const published = details.filter(({ status }) => status === "ok" || status === "published").length;
    let progress = "";
    if (published) {
      revalidatePath("/", "layout");
      revalidatePath("/sitemap.xml");
      const revised = await runBulkContent(staff.settings.pool, staff.sessionId, batch, { selection: "all" }).catch(() => null);
      if (revised) {
        const waiting = new Set(rows.filter(({ state }) => state === "pending").map(({ id }) => id));
        const unlocked = revised.rows.filter(({ id, state }) => waiting.has(id) && state === "ready").length;
        progress = ` · ${revised.counts.draft} intake drafts left · ${unlocked} newly eligible for import`;
      }
    }
    const verb = details.every(({ id }) => id.startsWith("associations/")) ? "approved" : "published";
    return { message: `${published} ${verb} of ${details.length} confirmed` + progress, details };
  } catch {
    return { message: "Review could not start. Refresh the queue and try again." };
  }
}
