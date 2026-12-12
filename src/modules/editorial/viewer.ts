import "server-only";
import { headers } from "next/headers";
import { getAuthRuntime } from "../platform/auth/runtime";
import { editorialViewer } from "./repository";

export async function currentDirectoryViewer(slug?: string) {
  try {
    const runtime = getAuthRuntime();
    if (!runtime) return null;
    const session = await runtime.auth.api.getSession({ headers: await headers() });
    return session && await editorialViewer(runtime.pool, session.session.id, slug);
  } catch { return null; }
}
