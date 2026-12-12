import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getAuthRuntime } from "../platform/auth/runtime";

export async function watchSession(request: Headers, mutation = false) {
  try {
    const runtime = getAuthRuntime();
    if (!runtime || (mutation && request.get("origin") !== runtime.origin)) return null;
    const session = await runtime.auth.api.getSession({ headers: request });
    return session && { db: runtime.db, userId: session.user.id };
  } catch {
    return null;
  }
}

export const currentWatcher = cache(async () => watchSession(await headers()));
