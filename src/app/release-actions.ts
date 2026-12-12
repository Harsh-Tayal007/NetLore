"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { contributorSession } from "../modules/contributors/session";
import { editorialResult } from "../modules/editorial/repository";
import { appealInput, rightsReview, takedownInput } from "../modules/platform/release/rights";
import { staffSession } from "./admin/session";

function revalidatePublicRecords() {
  revalidatePath("/discover");
  revalidatePath("/resources/[slug]","page");
  revalidatePath("/categories/[slug]","page");
  revalidatePath("/contributors");
  revalidatePath("/u/[handle]","page");
  revalidatePath("/sitemap.xml");
}

export async function deleteAccount(form: FormData) {
  const session = await contributorSession(await headers(),true);
  const outcome = !session ? "denied" : form.get("confirmation") !== "DELETE" ? "invalid" : await editorialResult(session.runtime.pool,
    "SELECT public.delete_own_account($1) AS result",[session.id]);
  if (outcome !== "ok" || !session) redirect(`/account/data?outcome=${encodeURIComponent(outcome)}`);
  const jar = await cookies();
  const prefix = new URL(session.runtime.origin).protocol === "https:" ? "__Secure-" : "";
  jar.delete(`${prefix}netlore.session_token`);
  revalidatePublicRecords();
  redirect("/login");
}

export async function requestRightsReview(form: FormData) {
  const session = await contributorSession(await headers(),true);
  const previous = form.get("previous");
  const details = form.get("details");
  const request = previous === null ? takedownInput.safeParse({ slug: form.get("slug"), details }).data
    : appealInput.safeParse({ previous,details }).data;
  const outcome = !session ? "denied" : !request ? "invalid" : await editorialResult(session.runtime.pool,"SELECT public.submit_rights_request($1,$2,$3,$4) AS result",
    [session.id,"slug" in request ? request.slug : null,"previous" in request ? request.previous : null,request.details]);
  redirect(`/rights?outcome=${encodeURIComponent(outcome)}`);
}

export async function decideRightsRequest(form: FormData) {
  const request = await headers();
  const staff = await staffSession(request);
  const input = rightsReview.safeParse({ id: form.get("id"), decision: form.get("decision"), reason: form.get("reason") }).data;
  const outcome = staff.state !== "ready" || request.get("origin") !== staff.settings.origin ? "denied" : !input ? "invalid" : await editorialResult(staff.settings.pool,
    "SELECT public.review_rights_request($1,$2,$3,$4) AS result",[staff.sessionId,input.id,input.decision,input.reason]);
  if (outcome === "hidden" || outcome === "restored") revalidatePublicRecords();
  redirect(`/admin/rights?outcome=${encodeURIComponent(outcome)}`);
}
