"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { staffSession } from "./admin/session";
import { contributorSession } from "../modules/contributors/session";
import { directorySlug } from "../modules/directory/input";
import { editorialNoteInput } from "../modules/editorial/input";
import { fandomRevision } from "../modules/fandoms/input";
import { listPublishedRecords, packRecordKind } from "../modules/published-records";
import { parsePackForm } from "../modules/starter-packs/input";
import { mutatePack } from "../modules/starter-packs/repository";

export async function searchPackRecords(kind: string, query: string) {
  const type = packRecordKind.safeParse(kind).data;
  const needle = z.string().trim().min(1).max(120).safeParse(query).data;
  const staff = await staffSession(await headers());
  if (staff.state !== "ready" || staff.role === "moderator" || !type || !needle) return [];
  return listPublishedRecords(staff.settings.pool, type, needle.normalize("NFC"));
}

export async function saveStarterPack(_: string, form: FormData) {
  const session = await contributorSession(await headers(), true);
  if (!session) return "Sign in to save this change.";
  const slug = directorySlug.safeParse(form.get("slug")).data;
  const operation = z.enum(["create","edit","publish","withdraw"]).safeParse(form.get("operation")).data;
  const head = operation === "create" ? null : fandomRevision.safeParse(form.get("head")).data;
  if (!slug || !operation || head === undefined) return "Check the pack slug and revision.";
  let payload: object | undefined = operation === "create" || operation === "edit" ? parsePackForm(form)
    : operation === "withdraw" ? z.object({ current: fandomRevision }).safeParse({ current: form.get("current") }).data : {};
  if (!payload) return "Check the title, description, tags and selected records. Include at least one record.";
  if (operation === "publish") {
    const note = editorialNoteInput.safeParse(form.get("reason") ?? "");
    if (!note.success || form.get("confirm") !== "yes") return "Confirm publication. Any editorial note must be at most 500 characters.";
    payload = { publicationNote: note.data };
  }
  const result = await mutatePack(session.runtime.pool,session.id,operation,slug,head,payload).catch(() => "unavailable");
  if (result !== "ok") return ({
    invalid: "Check the selected records, fandom and tags. Records must still be published.",
    duplicate: "The slug, tag or record is already used.", denied: "Your role cannot perform this action.",
    conflict: "The pack changed. Reopen the latest revision.", self_review: "A different owner or admin must publish this draft.",
  } as Record<string,string>)[result] ?? "The change could not be saved.";
  redirect("/admin/starter-packs/" + slug + (operation === "publish" ? "?published=1" : "?saved=1"));
}
