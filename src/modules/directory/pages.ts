import "server-only";
import type { Metadata } from "next";
import { cache } from "react";
import { getAuthRuntime } from "../platform/auth/runtime";
import { directorySlug, readDirectoryFilters, readRecentDirectoryCursor, type DirectoryOrder } from "./input";
import { listDirectory, listDirectoryPaths, readPublicResource } from "./repository";

export type DirectorySearchParams = Promise<{ q?: string | string[]; after?: string | string[]; sort?: string | string[]; view?: string | string[] }>;

export function canonicalUrl(path: string) {
  const configured = process.env.APP_ORIGIN;
  if (!configured && process.env.NODE_ENV !== "production") return new URL(path, "http://127.0.0.1:3000");
  const origin = new URL(configured ?? "");
  if (origin.origin !== configured || !["https:", "http:"].includes(origin.protocol) ||
      (process.env.NODE_ENV === "production" && origin.protocol !== "https:")) {
    throw new Error("Set APP_ORIGIN to the approved HTTPS origin.");
  }
  return new URL(path, origin);
}

export function directoryMetadata(path: string, title: string, description: string, noindex = false): Metadata {
  const url = canonicalUrl(path);
  return { title: `${title} | NetLore`, description, alternates: { canonical: url },
    openGraph: { type: "website", siteName: "NetLore", title, description, url },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

export const loadDirectoryPage = cache(async (query: string, after?: string, slug?: string, sort?: DirectoryOrder, decorate = false) => {
  if (slug !== undefined && !directorySlug.safeParse(slug).success) return null;
  try {
    const db = getAuthRuntime()?.db;
    return db && await listDirectory(db, { query, after, sort, decorate }, slug);
  } catch { return undefined; }
});

export const loadPublicResource = cache(async (slug: string) => {
  if (!directorySlug.safeParse(slug).success) return null;
  try {
    const db = getAuthRuntime()?.db;
    return db && await readPublicResource(db, slug);
  } catch { return undefined; }
});

export async function loadDirectoryPaths() {
  try {
    const db = getAuthRuntime()?.db;
    return db ? await listDirectoryPaths(db) : [];
  } catch { return []; }
}

export async function loadDirectorySearch(params: DirectorySearchParams, slug?: string) {
  const raw = await params;
  const base = readDirectoryFilters(raw);
  const sort: DirectoryOrder = raw.sort === "recent" ? "recent" : "directory";
  const after = sort === "recent" ? (typeof raw.after === "string" && readRecentDirectoryCursor(raw.after) ? raw.after : undefined) : base.after;
  const filters = { ...base, after, sort };
  const page = await loadDirectoryPage(filters.query, filters.after, slug, sort, true);
  return { page, filters, view: raw.view === "compact" ? "compact" as const : raw.view === "grid" ? "grid" as const : undefined,
    isSearch: raw.q !== undefined || raw.after !== undefined || raw.sort !== undefined || raw.view !== undefined };
}
