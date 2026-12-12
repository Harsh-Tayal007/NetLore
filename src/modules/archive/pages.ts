import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { directorySlug } from "../directory/input";
import { getAuthRuntime } from "../platform/auth/runtime";
import type { archiveKind } from "./input";
import type { HallOfFameLimit } from "./rankings";
import { archivePaths, archiveVoteState, listArchive, listArchiveGraveyard, listArchiveRewind, listNotableArchive, readArchive, relatedArchive } from "./repository";

export const loadArchive = cache(async (slug: string) => {
  if (!directorySlug.safeParse(slug).success) return null;
  const runtime = getAuthRuntime();
  return runtime ? readArchive(runtime.pool, slug).catch(() => undefined) : undefined;
});

export async function loadArchiveList(after: string | null, kind?: (typeof archiveKind.options)[number], query = "") {
  const runtime = getAuthRuntime();
  return runtime ? listArchive(runtime.pool, after, kind, query).catch(() => undefined) : undefined;
}

export async function loadRelatedArchive(slug: string, kind: (typeof archiveKind.options)[number]) {
  const runtime = getAuthRuntime();
  return runtime ? relatedArchive(runtime.pool, slug, kind).catch(() => []) : [];
}

export async function loadNotableArchive(limit: HallOfFameLimit) {
  const runtime = getAuthRuntime();
  return runtime ? listNotableArchive(runtime.pool, limit).catch(() => undefined) : undefined;
}

export const loadArchiveRewind = cache(async (year: number | null, after: string | null) => {
  const runtime = getAuthRuntime();
  return runtime ? listArchiveRewind(runtime.pool, year, after).catch(() => undefined) : undefined;
});

export const loadArchiveGraveyard = cache(async (after: string | null) => {
  const runtime = getAuthRuntime();
  return runtime ? listArchiveGraveyard(runtime.pool, after).catch(() => undefined) : undefined;
});

export async function loadArchiveVote(slug: string, revision: number) {
  try {
    const runtime = getAuthRuntime();
    if (!runtime) return undefined;
    const session = await runtime.auth.api.getSession({ headers: await headers() });
    return await archiveVoteState(runtime.pool, session?.session.id ?? null, slug, revision);
  } catch { return undefined; }
}

export async function loadArchivePaths() {
  const runtime = getAuthRuntime();
  return runtime ? archivePaths(runtime.pool).catch(() => []) : [];
}
