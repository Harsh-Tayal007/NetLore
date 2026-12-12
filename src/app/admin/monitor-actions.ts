"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { directorySlug } from "../../modules/directory/input";
import { staffSession } from "./session";

const recheckInput = z.object({ slug: directorySlug, revision: z.coerce.number().int().positive().max(2147483647) });

export async function requestRecheck(form: FormData) {
  const input = recheckInput.safeParse({ slug: form.get("slug"), revision: form.get("revision") });
  if (!input.success) redirect("/admin/resources");
  const request = await headers();
  const staff = await staffSession(request);
  let result = "denied";
  if (staff.state === "ready" && (staff.role === "admin" || staff.role === "owner") && request.get("origin") === staff.settings.origin) {
    try {
      const { rows: [outcome] } = await staff.settings.pool.query<{ result: string }>(
        "SELECT public.request_resource_recheck($1,$2,$3) AS result", [staff.sessionId, input.data.slug, input.data.revision],
      );
      result = outcome.result;
    } catch { result = "unavailable"; }
  }
  redirect(`/admin/resources/${input.data.slug}?monitor=${result}`);
}
