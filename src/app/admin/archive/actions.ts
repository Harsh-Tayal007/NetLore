"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { graveyardPath, rewindPath } from "../../../modules/archive/feeds";
import { archiveDecision, archiveRevision, readArchiveProposal } from "../../../modules/archive/input";
import { hallOfFamePath } from "../../../modules/archive/rankings";
import { directorySlug } from "../../../modules/directory/input";
import { editorialNoteInput } from "../../../modules/editorial/input";
import { staffSession } from "../session";

const draftMessages: Record<string, string> = {
  conflict: "The slug already exists or the base revision changed. Open the current entry and try again.",
  invalid: "The draft could not be saved. Check the source links, dates, and field lengths.",
  denied: "An authorized staff account is required.",
  unavailable: "The archive could not save the draft. Try again.",
};

async function verifiedAuthor() {
  const request = await headers();
  const staff = await staffSession(request);
  if (staff.state !== "ready" || staff.role === "moderator" || request.get("origin") !== staff.settings.origin) return null;
  return staff;
}

export async function saveArchiveDraft(_previous: { message: string }, form: FormData): Promise<{ message: string }> {
  const staff = await verifiedAuthor();
  if (!staff) return { message: draftMessages.denied };
  const parsed = readArchiveProposal(form);
  if (!parsed?.success) {
    const issue = parsed?.error.issues[0];
    const field = issue?.path.filter((part) => part !== "document").map((part) => typeof part === "number" ? part + 1 : part).join(" · ");
    return { message: field ? "Check " + field + ". " + (issue?.code === "custom" ? issue.message : "Enter a valid value.") : draftMessages.invalid };
  }
  const draft = parsed.data;
  const result = await staff.settings.pool.query<{ outcome: string }>("SELECT public.propose_archive($1,$2,$3,$4,$5,$6,$7) AS outcome",
    [staff.sessionId, draft.slug, draft.kind, draft.create, draft.base, draft.request, draft.document]).catch(() => null);
  const outcome = result?.rows[0]?.outcome ?? "unavailable";
  if (outcome !== "saved") return { message: Object.hasOwn(draftMessages, outcome) ? draftMessages[outcome] : draftMessages.unavailable };
  revalidatePath("/admin/archive");
  redirect("/admin/archive/" + draft.slug + "?outcome=saved");
}

export async function decideArchive(form: FormData) {
  const slug = directorySlug.safeParse(form.get("slug"));
  const revision = archiveRevision.safeParse(form.get("revision"));
  const decision = archiveDecision.safeParse(form.get("decision"));
  if (!slug.success || !revision.success || !decision.success) redirect("/admin/archive");
  const path = "/admin/archive/" + slug.data;
  const staff = await verifiedAuthor();
  if (!staff) redirect(path + "?outcome=denied");

  const shareCounts = decision.data === "publish" && form.get("share-counts") === "true";
  const note = editorialNoteInput.safeParse(form.get("reason") ?? "");
  if (decision.data === "publish" && (!note.success || form.get("confirm") !== "yes")) {
    redirect(path + "?" + new URLSearchParams({ revision: String(revision.data), outcome: "invalid" }));
  }
  const args = [staff.sessionId, slug.data, revision.data];
  const query = decision.data === "hide_counts"
    ? "SELECT public.withdraw_archive_counts($1,$2,$3) AS outcome"
    : shareCounts ? "SELECT public.publish_archive_counts($1,$2,$3,$4) AS outcome"
      : decision.data === "publish" ? "SELECT public.decide_archive($1,$2,$3,$4,$5) AS outcome"
      : "SELECT public.decide_archive($1,$2,$3,$4) AS outcome";
  const values = decision.data === "hide_counts" ? args : shareCounts ? [...args, note.data]
    : decision.data === "publish" ? [...args, decision.data, note.data] : [...args, decision.data];
  const result = await staff.settings.pool.query<{ outcome: string }>(query, values).catch(() => null);
  const outcome = result?.rows[0]?.outcome ?? "unavailable";
  if (outcome === "ok") {
    for (const route of ["/archive", "/archive/" + slug.data, "/culture/ratios", hallOfFamePath, rewindPath, graveyardPath,
      "/sitemap.xml", "/admin/archive", path]) revalidatePath(route);
  }
  redirect(path + "?" + new URLSearchParams({
    revision: String(revision.data), outcome: outcome === "ok" ? decision.data : outcome,
  }));
}
