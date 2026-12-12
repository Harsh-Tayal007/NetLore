import { z } from "zod";
import { communityName } from "../community-names";
import { directorySlug, readDirectoryFilters } from "../directory/input";
import { packRecordKind } from "../published-records";

export const packBanners = ["orbit", "signal", "atlas"] as const;
export const packItemLimit = 24;
const item = z.object({ kind: packRecordKind, slug: directorySlug });
export const packDraft = z.object({
  title: communityName(100),
  description: z.string().trim().min(1).max(1200).transform((value) => value.normalize("NFC")),
  banner: z.enum(packBanners),
  fandom: directorySlug.nullable(),
  tags: z.array(directorySlug).max(10).refine((tags) => new Set(tags).size === tags.length),
  items: z.array(item).min(1).max(packItemLimit).refine((items) => new Set(items.map(packItemKey)).size === items.length),
});

export function packItemKey(item: { kind: (typeof packRecordKind.options)[number]; slug: string }) {
  return item.kind + ":" + item.slug;
}

export function parsePackForm(form: FormData) {
  const raw = form.get("items");
  if (typeof raw !== "string" || raw.length > 4096) return;
  try {
    return packDraft.safeParse({
      title: form.get("title"), description: form.get("description"), banner: form.get("banner"),
      fandom: form.get("fandom") || null, tags: form.getAll("tags"), items: JSON.parse(raw),
    }).data;
  } catch { return; }
}

export function packFilters(params: Record<string, string | string[] | undefined>) {
  const { query } = readDirectoryFilters(params);
  return { query: query.normalize("NFC"), after: directorySlug.safeParse(params.after).data,
    tag: directorySlug.safeParse(params.tag).data, fandom: directorySlug.safeParse(params.fandom).data,
    kind: packRecordKind.safeParse(params.kind).data };
}
