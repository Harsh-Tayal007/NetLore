import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getAuthRuntime } from "../platform/auth/runtime";
import { fandomSlug } from "./input";
import { fandomPaths, readFandom } from "./repository";

export const currentFandomViewer = cache(async () => {
  try {
    const runtime = getAuthRuntime();
    const active = runtime && await runtime.auth.api.getSession({ headers: await headers() });
    return active && { runtime, userId: active.user.id, sessionId: active.session.id };
  } catch { return null; }
});

export const loadFandom = cache(async (slug: string) => {
  if (!fandomSlug.safeParse(slug).success) return null;
  const runtime = getAuthRuntime();
  return runtime ? readFandom(runtime.pool, slug).catch(() => undefined) : undefined;
});

export async function loadFandomPaths() {
  const runtime = getAuthRuntime();
  return runtime ? fandomPaths(runtime.pool).catch(() => []) : [];
}
