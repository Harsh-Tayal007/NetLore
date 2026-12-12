import { z } from "zod";
import { normalizePrivateUrl } from "../../shared/private-url";

export const directorySlug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const verificationState = z.enum(["documented", "uncertain", "disputed"]);
export type DirectoryOrder = "directory" | "recent";

export function readRecentDirectoryCursor(value: unknown) {
  if (typeof value !== "string" || value.length > 108) return undefined;
  const [at, slug, extra] = value.split("~");
  if (extra !== undefined || !directorySlug.safeParse(slug).success) return undefined;
  if (at === "unknown") return { at: "-infinity", slug };
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(at)) return undefined;
  const instant = new Date(at);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 19) !== at.slice(0, 19)) return undefined;
  return { at, slug };
}

export function directoryUrl(value: string) {
  const normalized = normalizePrivateUrl(value);
  if (!normalized || new TextEncoder().encode(normalized.normalizedUrl).length > 2048) return null;
  const url = new URL(normalized.normalizedUrl);
  const host = url.hostname.replace(/\.$/, "");
  if (url.port || !host.includes(".") || /^(?:\d+\.){3}\d+$/.test(host) ||
      /\.(?:localhost|test|invalid|example|local|internal|onion|home\.arpa)$/.test(host) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)) return null;
  url.hostname = host;
  return new TextEncoder().encode(url.href).length <= 2048 ? { href: url.href, host } : null;
}

export function readDirectoryFilters(params: { q?: string | string[]; after?: string | string[] }) {
  const raw = typeof params.q === "string" ? params.q : "";
  const query = /^.{0,120}$/u.test(raw) && !/\p{Cc}/u.test(raw) ? raw.trim() : "";
  const after = directorySlug.safeParse(params.after);
  return { query, after: after.success ? after.data : undefined, invalidQuery: params.q !== undefined && (typeof params.q !== "string" || (!!raw.trim() && !query)) };
}
