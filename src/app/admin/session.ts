import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { platformContext } from "../../modules/platform/access";
import { getAuthRuntime } from "../../modules/platform/auth/runtime";

export async function staffSession(request: Headers) {
  const settings = getAuthRuntime();
  if (!settings) return { state: "unavailable" } as const;
  try {
    const active = await settings.auth.api.getSession({ headers: request });
    if (!active) return { state: "anonymous" } as const;
    const actor = await platformContext(settings.pool, active.session.id);
    if (!actor || actor.staff_role === "member") return { state: "denied" } as const;
    return { state: "ready", settings, sessionId: active.session.id, role: actor.staff_role, handle: actor.profile_handle } as const;
  } catch {
    return { state: "unavailable" } as const;
  }
}

export const currentStaff = cache(async () => staffSession(await headers()));
