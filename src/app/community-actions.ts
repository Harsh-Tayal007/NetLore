"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { contributorSession } from "../modules/contributors/session";
import { editorialResult } from "../modules/editorial/repository";
import { communityAppeal, communityDecision, communityReport, reportHref, reportTarget } from "../modules/moderation/input";

export async function submitCommunityReport(form: FormData) {
  const target = reportTarget.safeParse({ kind: form.get("kind"), slug: form.get("slug") }).data;
  if (!target) redirect("/discover");
  const input = communityReport.safeParse({ ...target, fandom: form.get("fandom") || null,
    reason: form.get("reason"), details: form.get("details"), evidence: form.get("evidence") }).data;
  const session = await contributorSession(await headers(),true);
  const outcome = !session ? "denied" : !input ? "invalid" : await editorialResult(session.runtime.pool,
    "SELECT public.submit_community_report($1,$2,$3,$4,$5,$6,$7) AS result",
    [session.id,input.kind,input.slug,input.fandom,input.reason,input.details,input.evidence]);
  redirect(reportHref(target.kind,target.slug) + "&outcome=" + encodeURIComponent(outcome));
}

export async function decideCommunityReport(form: FormData) {
  const session = await contributorSession(await headers(),true);
  const scoped = form.get("scoped")==="1";
  const input = communityDecision.safeParse({ id: form.get("id"), version: form.get("version"), action: form.get("action"),
    assignee: form.get("assignee") ?? "", note: form.get("note") ?? "" }).data;
  const outcome = !session ? "denied" : !input ? "invalid" : await editorialResult(session.runtime.pool,
    "SELECT public.decide_community_report($1,$2,$3,$4,$5,$6) AS result",
    [session.id,input.id,input.version,input.action,input.assignee || null,input.note || null]);
  if (outcome==="ok" && (input?.action==="restore" || input?.action==="withdraw")) {
    revalidatePath("/fandoms/[slug]","page");
    revalidatePath("/creators/[slug]","page");
    revalidatePath("/starter-packs/[slug]","page");
    revalidatePath("/archive/[slug]","page");
    revalidatePath("/sitemap.xml");
  }
  const returnState = input?.action==="correction" && outcome==="ok" ? "correction" : "";
  redirect((scoped ? "/account/fandoms/reports" : "/admin/reports") + "?" + new URLSearchParams({ outcome, state: returnState }));
}

export async function appealCommunityReport(form: FormData) {
  const session = await contributorSession(await headers(),true);
  const input = communityAppeal.safeParse({ previous: form.get("previous"), details: form.get("details") }).data;
  const outcome = !session ? "denied" : !input ? "invalid" : await editorialResult(session.runtime.pool,
    "SELECT public.appeal_community_report($1,$2,$3) AS result",[session.id,input.previous,input.details]);
  redirect("/rights?" + new URLSearchParams({ moderation: outcome }) + "#community-reports");
}
