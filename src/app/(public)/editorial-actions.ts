"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { archiveRevision } from "../../modules/archive/input";
import { hallOfFamePath } from "../../modules/archive/rankings";
import { directorySlug } from "../../modules/directory/input";
import { validateProposal, reportInput, voteInput } from "../../modules/editorial/input";
import { editorialResult } from "../../modules/editorial/repository";
import { getAuthRuntime } from "../../modules/platform/auth/runtime";

async function actionSession() {
  try {
    const request = await headers();
    const runtime = getAuthRuntime();
    if (!runtime || request.get("origin") !== runtime.origin) return null;
    const session = await runtime.auth.api.getSession({ headers: request });
    return session && { pool: runtime.pool, id: session.session.id };
  } catch { return null; }
}

export async function submitProposal(_: { outcome: string }, form: FormData): Promise<{ outcome: string; issue?: { step: number; message: string } }> {
  const session = await actionSession();
  if (!session) return { outcome: "denied" };
  const { input, issue } = validateProposal(form, new Date().toISOString().slice(0, 10));
  if (!input) return { outcome: "invalid", issue };
  const outcome = await editorialResult(session.pool, "SELECT public.editorial_submit($1,$2,$3,$4,$5) AS result",
    [session.id, input.target, input.base, input.key, JSON.stringify(input.record)]);
  if (outcome === "invalid") return { outcome, issue: { step: 0,
    message: "The directory rejected the proposal. Use existing directory category slugs and, if supplied, published resource slugs for alternatives." } };
  return { outcome };
}

export async function resourceFeedback(form: FormData) {
  const path = directorySlug.safeParse(form.get("slug"));
  if (!path.success) redirect("/discover");
  const formAction = form.get("action");
  const report = formAction === "report" ? reportInput.safeParse({ slug: path.data, reason: form.get("reason"), details: form.get("details") }) : null;
  const vote = formAction === "vote" ? voteInput.safeParse({ slug: path.data, value: form.get("vote") }) : null;
  const session = await actionSession();
  const values = vote?.success ? ["vote", vote.data.value, null, null] : report?.success ? ["report", null, report.data.reason, report.data.details] : null;
  const outcome = !session ? "denied" : values ? await editorialResult(session.pool,
    "SELECT public.editorial_public_action($1,$2,$3,$4,$5,$6) AS result", [session.id, path.data, ...values]) : "invalid";
  if (outcome === "ok") revalidatePath(`/resources/${path.data}`);
  redirect(`/resources/${path.data}?feedback=${outcome}#community`);
}

export async function voteOnNotablePost(form: FormData) {
  const slug = directorySlug.safeParse(form.get("slug"));
  if (!slug.success) redirect(hallOfFamePath);
  const revision = archiveRevision.safeParse(form.get("revision"));
  const value = form.get("vote");
  const session = await actionSession();
  const outcome = !session ? "denied" : revision.success && (value === "1" || value === "0" || value === "-1")
    ? await editorialResult(session.pool, "SELECT public.cast_archive_vote($1,$2,$3,$4) AS result",
      [session.id, slug.data, revision.data, Number(value)])
    : "invalid";
  const path = "/archive/" + slug.data;
  if (outcome === "ok") {
    revalidatePath(path);
    revalidatePath(hallOfFamePath);
  }
  redirect(path + "?" + new URLSearchParams({ vote: outcome }) + "#notable-votes");
}
