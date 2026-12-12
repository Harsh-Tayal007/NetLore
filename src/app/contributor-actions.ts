"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { memberInput, staffInput } from "../modules/contributors/input";
import { contributorSession } from "../modules/contributors/session";
import { editorialResult } from "../modules/editorial/repository";
import { staffSession } from "./admin/session";

const memberPaths = { profile: "/account/profile", accept: "/account", apply: "/contributors/apply", suggest: "/suggestions" } as const;
const staffTabs = { flag: "applications", invite: "invites", revoke_invite: "invites", application: "applications", revoke_credit: "credits", respond: "suggestions" } as const;

function revalidateContributors() {
  revalidatePath("/account");
  revalidatePath("/contributors");
  revalidatePath("/u/[handle]", "page");
  revalidatePath("/resources/[slug]", "page");
  revalidatePath("/sitemap.xml");
}

export async function changeContributorAccount(form: FormData) {
  const action = form.get("action");
  const path = typeof action === "string" && Object.hasOwn(memberPaths,action) ? memberPaths[action as keyof typeof memberPaths] : "/account";
  const session = await contributorSession(await headers(), true);
  const input = memberInput(form);
  const outcome = !session ? "denied" : !input ? "invalid" : await editorialResult(session.runtime.pool,
    "SELECT public.contributor_member($1,$2,$3,$4) AS result", [session.id,input.action,input.id,JSON.stringify(input.payload)]);
  if (outcome === "ok" && input?.action === "profile") revalidateContributors();
  redirect(`${path}?outcome=${encodeURIComponent(outcome)}`);
}

export async function manageContributors(form: FormData) {
  const action = form.get("action");
  const tab = typeof action === "string" && Object.hasOwn(staffTabs,action) ? staffTabs[action as keyof typeof staffTabs] : "invites";
  const request = await headers();
  const staff = await staffSession(request);
  const input = staffInput(form);
  const outcome = staff.state !== "ready" || request.get("origin") !== staff.settings.origin ? "denied"
    : !input ? "invalid" : await editorialResult(staff.settings.pool,"SELECT public.contributor_staff($1,$2,$3,$4) AS result",
      [staff.sessionId,input.action,input.id,JSON.stringify(input.payload)]);
  if (outcome === "ok" && input?.action === "revoke_credit") revalidateContributors();
  if (outcome === "ok" && input?.action === "flag") revalidatePath("/contributors");
  redirect(`/admin/contributors?tab=${tab}&outcome=${encodeURIComponent(outcome)}`);
}
