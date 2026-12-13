"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { contributorSession } from "../modules/contributors/session";
import { watchSession } from "../modules/directory/watch-session";
import { editorialNoteInput } from "../modules/editorial/input";
import { fandomFollowingHref, fandomHref, fandomSection, fandomSectionHref, fandomSlug, readFandomFilters, readFandomMutation } from "../modules/fandoms/input";
import { changeFandomFollow, mutateFandom, revealFandomCard } from "../modules/fandoms/repository";
import { getAuthRuntime } from "../modules/platform/auth/runtime";
import { listPublishedRecords, publishedRecordKind } from "../modules/published-records";

export async function searchFandomAssociationRecords(kind: string, query: string) {
  const type = publishedRecordKind.safeParse(kind).data;
  const needle = z.string().trim().min(1).max(120).safeParse(query).data;
  if (!type || !needle) return [];
  const session = await contributorSession(await headers(), true);
  if (!session) return [];
  return listPublishedRecords(session.runtime.pool, type, needle.normalize("NFC"));
}

export async function updateFandomFollow(form: FormData) {
  const id = z.uuid().safeParse(form.get("id")).data;
  const choice = z.enum(["follow", "unfollow"]).safeParse(form.get("choice")).data;
  const slug = fandomSlug.safeParse(form.get("slug")).data;
  const rawAfter = form.get("after");
  const after = z.uuid().safeParse(rawAfter).data;
  const source = form.get("source");
  const section = fandomSection.safeParse(form.get("section")).data ?? "overview";
  const filters = readFandomFilters({ q: String(form.get("q") ?? ""), category: String(form.get("category") ?? ""),
    tag: String(form.get("tag") ?? ""), after: String(rawAfter ?? "") });
  const path = source === "following" ? fandomFollowingHref(after)
    : source === "explore" ? fandomHref(filters.query, filters.category, filters.after, filters.tag)
      : slug ? fandomSectionHref(slug, section, after) : "/account/fandoms";
  const viewer = await watchSession(await headers(), true);
  if (!viewer) redirect("/login");
  const saved = id && choice && await changeFandomFollow(viewer.db, viewer.userId, id, choice === "follow").catch(() => false);
  if (saved) {
    revalidatePath("/account/fandoms");
    revalidatePath("/fandoms");
    if (slug) revalidatePath("/fandoms/" + slug);
  }
  const params = new URLSearchParams({ outcome: saved ? "updated" : "unavailable" });
  if (after && path === "/account/fandoms") params.set("after", after);
  redirect(path + (path.includes("?") ? "&" : "?") + params);
}

export async function revealFandomSpoiler(slug: string, id: string) {
  const fandom = fandomSlug.safeParse(slug).data;
  const key = z.uuid().safeParse(id).data;
  if (!fandom || !key) return null;
  const runtime = getAuthRuntime();
  return runtime ? revealFandomCard(runtime.pool, fandom, key).catch(() => null) : null;
}

export async function updateFandom(form: FormData) {
  const scoped = form.get("scope") === "assigned";
  const base = scoped ? "/account/fandoms/manage" : "/admin/fandoms";
  const mutation = readFandomMutation(form);
  const slug = mutation?.slug ?? fandomSlug.safeParse(form.get("slug")).data;
  const operation = form.get("operation");
  const taxonomy = operation === "category" || operation === "tag" || operation === "tag_alias";
  const fromIndex = taxonomy || operation === "create";
  const path = slug && !fromIndex ? base + "/" + slug : base;
  const suffix = taxonomy ? "?mode=taxonomy&" : "?";
  if (!mutation) redirect(path + suffix + "outcome=invalid");
  const session = await contributorSession(await headers(), true);
  if (!session) redirect("/login");
  if (mutation.operation === "publish") {
    const note = editorialNoteInput.safeParse(form.get("reason") ?? "");
    if (!note.success || form.get("confirm") !== "yes") redirect(path + suffix + "outcome=invalid");
    mutation.payload.publicationNote = note.data;
  }
  const result = await mutateFandom(session.runtime.pool, session.id, mutation).catch(() => "unavailable");
  if (result === "ok") {
    const { operation, slug, payload } = mutation;
    const publication = operation === "publish" || operation === "withdraw";
    const association = operation === "approve" || operation === "remove";
    if (publication) {
      revalidatePath("/fandoms");
      revalidatePath("/sitemap.xml");
      revalidatePath("/account/fandoms");
    }
    if (publication || association) revalidatePath("/fandoms/" + slug);
    if (association || operation === "propose") {
      revalidatePath("/admin");
      revalidatePath("/admin/reviews");
      revalidatePath("/admin/content");
    }
    if (operation === "tag_alias") revalidatePath("/fandoms");
    if (publication || (association && payload.kind === "resource")) revalidatePath("/resources/[slug]", "page");
    if (publication || (association && payload.kind === "archive")) revalidatePath("/archive/[slug]", "page");
  }
  const destination = mutation.operation === "create" && result === "ok" ? "/admin/fandoms/" + mutation.slug : path;
  if (result === "ok") revalidatePath(base);
  redirect(destination + suffix + new URLSearchParams({ outcome: result === "ok" && operation === "publish" ? "published" : result }));
}

export async function saveFandomDraft(_: string, form: FormData) {
  const session = await contributorSession(await headers(), true);
  if (!session) return "Sign in to save your draft.";
  const mutation = readFandomMutation(form);
  if (!mutation || !["create", "edit"].includes(mutation.operation)) {
    return "Check required fields, taxonomy choices, and the permanent URL slug. Search aliases must be distinct.";
  }
  const result = await mutateFandom(session.runtime.pool, session.id, mutation).catch(() => "unavailable");
  if (result !== "ok") return ({
    duplicate: "This slug or an alias is already reserved. Open the existing draft or choose a different name.",
    denied: "You do not have access to save this draft.",
    conflict: "This draft changed. Copy your edits and reopen it before saving.",
    invalid: "The database rejected the draft. Check its category, tags, aliases, and appearance.",
  } as Record<string, string>)[result] ?? "The draft could not be saved. Try again.";
  const base = form.get("scope") === "assigned" ? "/account/fandoms/manage" : "/admin/fandoms";
  revalidatePath(base);
  redirect(base + "/" + mutation.slug + "?outcome=ok");
}
