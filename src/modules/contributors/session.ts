import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getAuthRuntime } from "../platform/auth/runtime";

export async function contributorSession(request: Headers, mutation = false) {
  try {
    const runtime = getAuthRuntime();
    if (!runtime || (mutation && request.get("origin") !== runtime.origin)) return null;
    const active = await runtime.auth.api.getSession({ headers: request });
    return active && { runtime, id: active.session.id, userId: active.user.id };
  } catch { return null; }
}

export const currentContributor = cache(async () => contributorSession(await headers()));
