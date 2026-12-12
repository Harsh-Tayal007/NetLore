"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { directorySlug } from "../modules/directory/input";
import { changeWatch, isNotificationId, markNotificationRead, setResourceWatch } from "../modules/directory/watchlist";
import { watchSession } from "../modules/directory/watch-session";

async function viewer() {
  return watchSession(await headers(), true);
}

export async function toggleResourceWatch(form: FormData) {
  const slug = directorySlug.safeParse(form.get("slug"));
  if (!slug.success) redirect("/discover");
  const choice = form.get("choice");
  const session = await viewer();
  let outcome = "denied";
  if (session && (choice === "watch" || choice === "remove")) {
    try {
      const updated = await setResourceWatch(session.db, session.userId, slug.data, choice === "watch");
      outcome = updated ? choice === "watch" ? "watching" : "removed" : "unavailable";
    } catch { outcome = "unavailable"; }
  }
  redirect(`/resources/${slug.data}?watch=${outcome}#watch-resource`);
}

export async function updateWatchlist(form: FormData) {
  const id = z.uuid().safeParse(form.get("resourceId"));
  const choice = z.enum(["remove", "enable", "pause"]).safeParse(form.get("choice"));
  const after = z.uuid().safeParse(form.get("after"));
  const params = new URLSearchParams();
  if (after.success) params.set("after", after.data);
  const session = await viewer();
  if (!session || !id.success || !choice.success) params.set("outcome", "unavailable");
  else {
    try {
      await changeWatch(session.db, session.userId, id.data, choice.data);
      params.set("outcome", "updated");
    } catch { params.set("outcome", "unavailable"); }
  }
  redirect(`/account/watchlist?${params}`);
}

export async function readNotification(form: FormData) {
  const id = form.get("id");
  const before = form.get("before");
  const params = new URLSearchParams();
  if (typeof before === "string" && isNotificationId(before)) params.set("before", before);
  const session = await viewer();
  if (!session || typeof id !== "string" || !isNotificationId(id)) params.set("outcome", "unavailable");
  else {
    try {
      await markNotificationRead(session.db, session.userId, id);
      params.set("outcome", "read");
    } catch { params.set("outcome", "unavailable"); }
  }
  redirect(`/account/notifications?${params}`);
}
