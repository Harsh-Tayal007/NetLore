"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { contributorSession } from "../modules/contributors/session";
import { challengeInput, extensionOrigin } from "../modules/extension/access";

export async function approveExtension(form: FormData) {
  const challenge = challengeInput.safeParse(form.get("challenge")).data;
  const session = await contributorSession(await headers(),true);
  let outcome = "denied";
  if (session && challenge && extensionOrigin.safeParse(process.env.NETLORE_EXTENSION_ORIGIN).success) {
    const result = await session.runtime.pool.query<{ outcome: string }>(
      "SELECT public.extension_approve($1,$2) AS outcome",[session.id,challenge]).catch(() => null);
    outcome = result?.rows[0].outcome ?? "unavailable";
  }
  redirect("/account/extensions?" + new URLSearchParams({ outcome }));
}

export async function revokeExtension(form: FormData) {
  const id = z.uuid().safeParse(form.get("id")).data;
  const session = await contributorSession(await headers(),true);
  const result = session && id && await session.runtime.pool.query<{ done: boolean }>(
    "SELECT public.extension_revoke($1,$2) AS done",[session.id,id]).catch(() => null);
  redirect("/account/extensions?outcome=" + (result && result.rows[0].done ? "revoked" : "denied"));
}
