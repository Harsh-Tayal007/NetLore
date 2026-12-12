"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { contributorSession } from "../modules/contributors/session";
import { lostLead, lostPath, lostRequest, lostReview } from "../modules/lost/input";
import { reviewLost, submitLead, submitLost } from "../modules/lost/repository";

const messages: Record<string,string> = {
  denied: "You do not have access to this action.", verification_required: "Verify your email before contributing.",
  duplicate: "This request or evidence link has already been submitted.", rate_limited: "You have reached the contribution limit. Try again later.",
  invalid: "Check the dates, text and public evidence links. Found requires a published record or archived version.",
  not_found: "This request is unavailable or no longer accepts suggestions.", queue_full: "This request has 20 suggestions awaiting review.",
  conflict: "This request, suggestion or publication changed. Reload and review the current record.",
  self_review: "A different owner or admin must review this contribution.", unavailable: "Lost & Found is temporarily unavailable.",
};

export async function sendLostRequest(_: string, form: FormData) {
  const session = await contributorSession(await headers(),true);
  if (!session) return messages.denied;
  const input = lostRequest.safeParse(Object.fromEntries(form));
  if (!input.success) return "Check the title, description, date, tags and links. Include an original link, evidence, or a published Archive entry.";
  const result = await submitLost(session.runtime.pool,session.id,input.data).catch(() => "unavailable");
  if (result !== "ok") return messages[result] ?? messages.unavailable;
  revalidatePath(lostPath);
  return "Request submitted for independent review. Check My requests for its status.";
}

export async function sendLostLead(_: string, form: FormData) {
  const session = await contributorSession(await headers(),true);
  if (!session) return messages.denied;
  const input = lostLead.safeParse(Object.fromEntries(form));
  if (!input.success) return "Include a public HTTPS evidence link and explain how it matches the original.";
  const result = await submitLead(session.runtime.pool,session.id,input.data).catch(() => "unavailable");
  if (result !== "ok") return messages[result] ?? messages.unavailable;
  return "Suggestion submitted for review.";
}

export async function decideLost(_: string, form: FormData) {
  const session = await contributorSession(await headers(),true);
  if (!session) return messages.denied;
  const input = lostReview.safeParse(Object.fromEntries(form));
  if (!input.success) return "Select an action and enter a review note.";
  const result = await reviewLost(session.runtime.pool,session.id,input.data).catch(() => "unavailable");
  if (result !== "ok") return messages[result] ?? messages.unavailable;
  revalidatePath(lostPath);
  revalidatePath(`${lostPath}/${input.data.id}`);
  revalidatePath(`/admin${lostPath}`);
  return "Review saved.";
}
