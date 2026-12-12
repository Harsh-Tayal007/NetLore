import { archiveKind } from "./input";

export const archivePath = "/archive";

export function readArchiveKind(value: unknown) {
  return archiveKind.safeParse(value).data;
}

export function archiveListHref(query: string, after?: string | null, kind?: ReturnType<typeof readArchiveKind>) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (kind) params.set("kind", kind);
  if (after) params.set("after", after);
  return params.size ? archivePath + "?" + params : archivePath;
}
