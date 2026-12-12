"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { staffSession } from "../session";
import { canManagePlatform } from "../staff-links";

const retryInput = z.object({ id: z.uuid(), finishedAt: z.iso.datetime({ offset: true }) });

export async function retryJob(form: FormData) {
  const input = retryInput.safeParse({ id: form.get("id"), finishedAt: form.get("finishedAt") });
  if (!input.success) redirect("/admin/operations?outcome=changed");

  const request = await headers();
  const staff = await staffSession(request);
  let result = "denied";
  if (staff.state === "ready" && canManagePlatform(staff.role) && request.get("origin") === staff.settings.origin) {
    try {
      const { rows: [outcome] } = await staff.settings.pool.query<{ result: string }>(
        "SELECT public.retry_dead_job($1,$2,$3) AS result",
        [staff.sessionId, input.data.id, input.data.finishedAt],
      );
      result = outcome.result;
    } catch { result = "unavailable"; }
  }
  redirect(`/admin/operations?outcome=${result}`);
}
