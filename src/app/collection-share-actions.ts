"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { contributorSession } from "../modules/contributors/session";
import { createCollectionShare,revokeCollectionShare,selectedShareKeys } from "../modules/sharing/collections";
import { previewBookmarkSnapshot, revokeBookmarkSnapshot, snapshotInput, storeBookmarkSnapshot } from "../modules/sharing/bookmark-snapshots";

export async function publishCollectionShare(_: string, form: FormData) {
  const session = await contributorSession(await headers(),true);
  if (!session) return "Sign in to share a collection.";
  const collection = z.uuid().safeParse(form.get("collection")).data;
  const title = z.string().trim().min(1).max(100).regex(/^[^\p{Cc}\p{Cs}]+$/u).safeParse(form.get("title")).data;
  const records = selectedShareKeys(form.getAll("record"));
  if (!collection || !title || !records || form.get("consent") !== "yes") return "Enter a public title, select one to thirty records, and confirm sharing.";
  const result = await createCollectionShare(session.runtime.db,session.userId,{ collection,title,records,origin:session.runtime.origin })
    .catch(() => "unavailable" as const);
  if (result==="invalid") return "The collection or selected records changed. Reload and check your selection.";
  if (result==="limit") return "Revoke an existing link before creating another. Up to 25 links can be active.";
  if (result==="unavailable") return "Sharing is temporarily unavailable.";
  revalidatePath("/library/shares");
  redirect("/library/shares?created=1");
}

export async function removeCollectionShare(_: string, form: FormData) {
  const session = await contributorSession(await headers(),true);
  const token = z.uuid().safeParse(form.get("token")).data;
  if (!session || !token) return "This share could not be revoked.";
  const revoked = await (form.get("type") === "saved"
    ? revokeBookmarkSnapshot(session.runtime.db,session.userId,token)
    : revokeCollectionShare(session.runtime.db,session.userId,token)).catch(() => false);
  if (!revoked) return "This share could not be revoked or is already unavailable.";
  revalidatePath("/library/shares");
  revalidatePath(`/shared/${token}`);
  redirect("/library/shares?revoked=1");
}

function parseSnapshot(form: FormData) {
  return snapshotInput.safeParse({
    collection: form.get("collection") || null, replace: form.get("replace") || null, title: form.get("title"),
    bookmarks: form.getAll("bookmark"), children: form.getAll("child"),
    includeTitles: form.get("titles") === "yes", includeName: form.get("folderName") === "yes",
    includeNotes: form.get("notes") === "yes", includeTags: form.get("tags") === "yes", expiry: form.get("expiry"),
  }).data;
}

export async function previewSavedShare(form: FormData) {
  const session = await contributorSession(await headers(), true);
  const input = parseSnapshot(form);
  if (!session || !input) return { message:"Sign in and select one to thirty bookmarks." } as const;
  const preview = await previewBookmarkSnapshot(session.runtime.db,session.userId,session.runtime.origin,input).catch(() => undefined);
  return preview ? { preview } as const : { message: preview === null
    ? "Remove unavailable or sensitive links and fields, then check the selection again."
    : "The preview is temporarily unavailable." } as const;
}

export async function publishSavedShare(form: FormData) {
  const session = await contributorSession(await headers(),true);
  const input = parseSnapshot(form);
  const digest = z.string().regex(/^[a-f0-9]{64}$/).safeParse(form.get("digest")).data;
  if (!session || !input || !digest || form.get("consent") !== "yes") return { message:"Preview and confirm the public snapshot before sharing." } as const;
  const result = await storeBookmarkSnapshot(session.runtime.db,session.userId,session.runtime.origin,input,digest).catch(() => "unavailable" as const);
  if (result === "limit") return { message:"The share limit was reached. Wait or revoke another active link." } as const;
  if (result === "stale") return { message:"The bookmarks or settings changed. Preview your selection again." } as const;
  if (result === "unavailable") return { message:"Sharing is unavailable. Check that the bookmark sharing migration was applied." } as const;
  revalidatePath("/library/shares");
  revalidatePath(`/shared/${result.token}`);
  return { url:new URL(`/shared/${result.token}`,session.runtime.origin).href } as const;
}
