"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withOwner } from "../db/database";
import { communityName } from "../modules/community-names";
import { watchSession } from "../modules/directory/watch-session";
import { mutualId, mutualPlatform, mutualReference, parseMutualAccount, readMutualDetails, readObservation, readReminderSchedule } from "../modules/mutuals/input";
import { changeReminder, saveReminder, setContactArchived } from "../modules/mutuals/reminders";
import { importMutualTransfer, mutualTransferBytes, parseMutualTransfer } from "../modules/mutuals/transfer";
import { addCircle, attachMutual, createMutual, deleteCircle, deleteMutual, detachMutual, editMutual, removeMutualAccount,
  deleteObservation, listMutuals, mutualOptions, readMutual, readMutualHistory, saveObservation, setMutualAccount, type MutualAttachment } from "../modules/mutuals/repository";

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

function accountInput(form: FormData) {
  const reference = text(form, "profile").trim();
  const handle = text(form, "handle").trim();
  return parseMutualAccount(reference || handle, text(form, "platform"), text(form, "label"), reference ? handle : "");
}

async function signedIn() {
  const owner = await watchSession(await headers(), true);
  if (!owner) redirect("/login");
  return owner;
}

function finish(path: string, message?: "saved" | "unavailable"): never {
  revalidatePath("/mutuals");
  if (path !== "/mutuals") revalidatePath(path);
  redirect(path + (message ? "?outcome=" + message : ""));
}

export async function saveMutual(_: string, form: FormData): Promise<string> {
  const owner = await signedIn();
  const mode = z.enum(["create", "edit"]).safeParse(form.get("mode")).data;
  const account = mode === "create" && text(form, "profile").trim() ? accountInput(form) : undefined;
  if (account && !text(form, "nickname").trim() && !text(form, "display_name").trim()) {
    const label = account.handle?.replace(/^@/, "") ?? (account.url ? new URL(account.url).hostname : "");
    if (communityName(100).safeParse(label).success) form.set("nickname", label);
  }
  const details = readMutualDetails(form);
  if (!details.success) {
    const field = details.error.issues[0]?.path[0];
    return field ? "Check " + String(field).replaceAll("_", " ") + " and its length or format." : "Enter a nickname or display name.";
  }
  if (mode === "create") {
    const reference = text(form, "profile").trim();
    const fandomField = text(form, "fandom");
    const fandom = fandomField ? mutualReference.safeParse(fandomField).data : undefined;
    const circleField = text(form, "circle");
    const circle = circleField ? mutualId.safeParse(circleField).data : undefined;
    if ((reference && !account) || (fandomField && !fandom)) return "Enter a public HTTPS profile or select a platform for a handle.";
    if (circleField && !circle) return "Select an existing circle.";
    const id = await createMutual(owner.db, owner.userId, details.data, account ?? undefined, fandom, circle).catch(() => null);
    if (!id) return "Could not save the contact. Check the selected fandom and profile.";
    finish("/mutuals/" + id, "saved");
  }
  const id = mutualId.safeParse(form.get("id")).data;
  const version = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.int().max(2147483647)).safeParse(form.get("version")).data;
  if (mode !== "edit" || !id || !version) return "Open the current contact before editing it.";
  const saved = await editMutual(owner.db, owner.userId, id, version, details.data).catch(() => false);
  if (!saved) return "The contact could not be saved. Reopen it and check for changes.";
  return finish("/mutuals/" + id, "saved");
}

export async function changeMutual(form: FormData) {
  const owner = await signedIn();
  const id = mutualId.safeParse(form.get("id")).data;
  if (!id) redirect("/mutuals");
  const target = mutualId.safeParse(form.get("target")).data;
  const path = "/mutuals/" + id;

  const save = async () => {
    switch (form.get("operation")) {
      case "delete":
        return deleteMutual(owner.db, owner.userId, id);
      case "archive":
      case "restore":
        return setContactArchived(owner.db, owner.userId, id, form.get("operation") === "archive");
      case "account": {
        const account = accountInput(form);
        if (!account || (form.has("target") && !target)) return false;
        return setMutualAccount(owner.db, owner.userId, id, account, form.get("primary") === "on", target);
      }
      case "remove_account":
        return !!target && removeMutualAccount(owner.db, owner.userId, id, target);
      case "attach": {
        const kind = form.get("kind");
        const slug = mutualReference.safeParse(form.get("target")).data;
        const name = communityName(60).safeParse(form.get("target")).data;
        let item: MutualAttachment | undefined;
        if ((kind === "circle" || kind === "bookmark") && target) item = { kind, id: target };
        if ((kind === "creator" || kind === "fandom") && slug) item = { kind, slug };
        if (kind === "tag" && name) item = { kind, name };
        return !!item && attachMutual(owner.db, owner.userId, id, item);
      }
      case "detach": {
        const kind = z.enum(["circle", "bookmark", "fandom", "tag", "creator"]).safeParse(form.get("kind")).data;
        return !!kind && (kind === "creator" || !!target) && detachMutual(owner.db, owner.userId, id, kind, target ?? "");
      }
      default:
        return false;
    }
  };
  const saved = await save().catch(() => false);
  if (saved && form.get("operation") === "delete") finish("/mutuals", "saved");
  finish(path, saved ? "saved" : "unavailable");
}

export async function changeCircle(form: FormData) {
  const owner = await signedIn();
  const operation = form.get("operation");
  const name = communityName(60).safeParse(form.get("name")).data;
  const id = mutualId.safeParse(form.get("id")).data;
  const saved = operation === "add" && name ? await addCircle(owner.db, owner.userId, name).catch(() => false)
    : operation === "delete" && id ? await deleteCircle(owner.db, owner.userId, id).catch(() => false) : false;
  finish("/mutuals/circles", saved ? "saved" : "unavailable");
}

export async function searchMutualContacts(form: FormData) {
  const owner = await signedIn();
  if (form.get("reset") === "1") form = new FormData();
  const query = z.string().trim().max(120).safeParse(form.get("q")).data ?? "";
  const circle = mutualId.safeParse(form.get("circle")).data;
  const fandom = mutualReference.safeParse(form.get("fandom")).data;
  const platform = mutualPlatform.safeParse(form.get("platform")).data;
  const tag = mutualId.safeParse(form.get("tag")).data;
  const sort = z.enum(["recent", "name", "added"]).safeParse(form.get("sort")).data ?? "recent";
  const after = mutualId.safeParse(form.get("after")).data;
  const favorite = form.get("favorite") === "1";
  const filters = { query, circle, fandom, platform, tag, sort, favorite, after, archived: form.get("archived") === "1" };
  const data = await listMutuals(owner.db, owner.userId, filters).catch(() => null);
  return { data, filters };
}

export async function searchMutualReferences(query: string) {
  const owner = await signedIn();
  const needle = z.string().trim().max(120).safeParse(query).data;
  return needle === undefined ? null : mutualOptions(owner.db, owner.userId, needle).catch(() => null);
}

export async function changeIdentityObservation(form: FormData) {
  const owner = await signedIn();
  const contact = mutualId.safeParse(form.get("contact")).data;
  if (!contact) redirect("/mutuals");
  const id = mutualId.safeParse(form.get("observation")).data;
  const operation = form.get("operation");
  const data = readObservation(form);
  const saved = operation === "delete" && id ? await deleteObservation(owner.db, owner.userId, contact, id).catch(() => false)
    : data.success && (operation === "create" || (operation === "edit" && id))
      ? await saveObservation(owner.db, owner.userId, contact, data.data, id).catch(() => false) : false;
  revalidatePath("/mutuals/" + contact);
  redirect("/mutuals/" + contact + "?outcome=" + (saved ? "saved" : "unavailable") + "#memory");
}

export async function updateReminder(form: FormData) {
  const owner = await signedIn();
  const id = mutualId.safeParse(form.get("contact")).data;
  const reminder = mutualId.safeParse(form.get("reminder")).data;
  if (!id) redirect("/mutuals");
  const operation = z.enum(["save","completed","cancelled","dismissed","delete"]).safeParse(form.get("operation")).data;
  const payload = operation === "save" ? readReminderSchedule(form) : null;
  const result = operation === "save" && payload && payload.due.getTime() > Date.now() && (!form.has("reminder") || reminder)
    ? await saveReminder(owner.db,owner.userId,id,payload.title,payload.due,reminder).catch(() => false)
    : operation && operation !== "save" && reminder ? await changeReminder(owner.db,owner.userId,id,reminder,operation).catch(() => false) : false;
  revalidatePath("/mutuals/" + id);
  revalidatePath("/account/notifications");
  redirect("/mutuals/" + id + "?outcome=" + (result ? "saved" : "unavailable") + "#reminders");
}

type ImportState = { error?: string; digest?: string; applied?: boolean; receipt?: Awaited<ReturnType<typeof importMutualTransfer>> };

export async function runMutualImport(_: ImportState, form: FormData): Promise<ImportState> {
  const owner = await signedIn();
  const file = form.get("file");
  const mode = form.get("mode");
  if (!(file instanceof File) || file.size === 0 || file.size > mutualTransferBytes || (mode !== "preview" && mode !== "apply"))
    return { error: "Choose a NetLore JSON file up to 512 KiB." };
  const contents = await file.text();
  const digest = createHash("sha256").update(contents).digest("hex");
  if (mode === "apply" && form.get("digest") !== digest) return { error: "Preview this file before applying it." };
  let parsed;
  try { parsed = parseMutualTransfer(contents); }
  catch (error) { return { error: error instanceof Error ? error.message : "Check the archive format." }; }
  try {
    const receipt = await importMutualTransfer(owner.db, owner.userId, parsed, mode === "apply");
    if (mode === "apply") revalidatePath("/mutuals");
    return { receipt, digest, applied: mode === "apply" };
  } catch { return { error: "The import could not be saved. Your workspace was preserved." }; }
}

export async function selectOrbitContact(contact: string) {
  const owner = await signedIn();
  const id = mutualId.safeParse(contact).data;
  if (!id) return null;
  const record = await readMutual(owner.db,owner.userId,id).catch(() => null);
  if (!record) return null;
  const history = await readMutualHistory(owner.db,owner.userId,id);
  return {
    notes: record.contact.notes, recognition: record.contact.recognition,
    accounts: record.accounts.slice(0,8).map((row) => row.handle ?? row.label ?? row.platform),
    history: history.slice(0,6).flatMap((row) => row.handle ?? row.display_name ?? row.nickname ?? []),
    circles: record.circles.slice(0,8).map(({name})=>name),
    fandoms: record.fandoms.slice(0,8).flatMap(({title})=>title ?? []),
    bookmarks: record.bookmarks.slice(0,8).map(({title})=>title ?? "Saved link"),
  };
}

export async function selectOrbitBookmark(bookmark: string) {
  const owner = await signedIn();
  const id = mutualId.safeParse(bookmark).data;
  if (!id) return null;
  return withOwner(owner.db,owner.userId,async (tx) => {
    const row = await tx.selectFrom("bookmark").select(["title","original_url","note"]).where("owner_id","=",owner.userId)
      .where("id","=",id).executeTakeFirst();
    return row ?? null;
  });
}

