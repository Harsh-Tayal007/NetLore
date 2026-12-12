"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assignableRoles, changePlatform } from "../../modules/platform/access";
import { staffSession } from "./session";

const roleInput = z.object({
  action: z.enum(["role.grant", "role.revoke"]),
  target: z.string().regex(/^[A-Za-z0-9_]{3,30}$/),
  value: z.enum(assignableRoles),
});
const flagInput = z.enum(["true", "false"]);

export async function manageStaff(form: FormData) {
  const request = await headers();
  const staff = await staffSession(request);
  if (staff.state !== "ready" || request.get("origin") !== staff.settings.origin) redirect("/admin?outcome=denied");
  const action = form.get("action");
  const flag = action === "flag.set" ? flagInput.safeParse(form.get("value")) : null;
  const role = !flag ? roleInput.safeParse({ action, target: form.get("target"), value: form.get("value") }) : null;
  const input = flag?.success ? { action: "flag.set", target: "local_registration", value: flag.data }
    : role?.success ? role.data : null;
  if (!input) redirect("/admin?outcome=invalid");
  const outcome = await changePlatform(staff.settings.pool, staff.sessionId, input.action, input.target, input.value)
    .catch(() => "unavailable");
  redirect(`/admin?outcome=${encodeURIComponent(outcome)}`);
}
