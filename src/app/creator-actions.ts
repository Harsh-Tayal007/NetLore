"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { contributorSession } from "../modules/contributors/session";
import { editorialNoteInput } from "../modules/editorial/input";
import { fandomSlug, fandomRevision } from "../modules/fandoms/input";
import { parseCreatorForm } from "../modules/creators/input";
import { changeCreator } from "../modules/creators/repository";

export async function saveCreator(_: string, form: FormData): Promise<string> {
  const session = await contributorSession(await headers(), true);
  if (!session) return "Sign in before making changes.";
  const operation = z.enum(["create","edit","publish","withdraw"]).safeParse(form.get("operation")).data;
  const slug = fandomSlug.safeParse(form.get("slug")).data;
  const head = operation === "create" ? null : fandomRevision.safeParse(form.get("head")).data;
  if (!operation || !slug || head === undefined) return "Check the fixed creator slug and current revision.";
  let payload: object = {};
  if (operation === "create" || operation === "edit") {
    const input = parseCreatorForm(form);
    if (!("payload" in input) || !input.payload) return input.error ?? "Check the draft fields.";
    payload = input.payload;
  } else if (operation === "publish") {
    const note = editorialNoteInput.safeParse(form.get("reason") ?? "");
    if (!note.success || form.get("confirm") !== "yes") return "Confirm publication. Any editorial note must be at most 500 characters.";
    payload = { publicationNote: note.data };
  }
  const result = await changeCreator(session.runtime.pool,session.id,operation,slug,head,payload).catch(() => "unavailable");
  if (result !== "ok") return ({
    invalid: "Check the account URLs, citations, and linked published slugs.", duplicate: "The slug, account URL, or association is already used.",
    denied: "Your role cannot perform this action.",
    self_review: "A different authorized owner or admin must publish this draft.", conflict: "The draft changed. Reopen the latest revision.",
  } as Record<string,string>)[result] ?? "The change could not be saved.";
  revalidatePath("/admin/creators");
  if (operation === "publish" || operation === "withdraw") {
    revalidatePath("/creators");
    revalidatePath("/creators/" + slug);
    revalidatePath("/fandoms/[slug]", "page");
    revalidatePath("/sitemap.xml");
  }
  redirect("/admin/creators/" + slug + (operation === "publish" ? "?published=1" : "?saved=1"));
}
