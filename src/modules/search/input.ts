import { z } from "zod";
import { platforms } from "../creators/input";
import { directorySlug } from "../directory/input";

export const searchKinds = ["resource","archive","fandom","creator","pack"] as const;
export type SearchKind = typeof searchKinds[number];
export const searchText = z.string().trim().max(120).refine((value) => !/[\p{Cc}\p{Cs}]/u.test(value))
  .transform((value) => value.normalize("NFC"));
export const searchFilters = z.object({
  q: searchText, kind: z.enum(searchKinds).optional(), category: directorySlug.optional(), tag: searchText.optional(),
  fandom: directorySlug.optional(), platform: z.enum(platforms).optional(), since: z.iso.date().optional(),
  precision: z.enum(["unknown","year","month","day"]).optional(),
  availability: z.enum(["up","degraded","blocked","redirected","gone","unknown"]).optional(),
  page: z.union([z.string().regex(/^[1-9][0-9]?$/).transform(Number),z.number().int()]).pipe(z.number().min(1).max(20)),
});
export type SearchFilters = z.infer<typeof searchFilters>;
export const publicSearchKinds = [...searchKinds,"lost"] as const;
export type PublicSearchKind = typeof publicSearchKinds[number];
export const publicSearchFilters = searchFilters.extend({ kind: z.enum(publicSearchKinds).optional() });
export type PublicSearchFilters = z.infer<typeof publicSearchFilters>;
export const personalSearch = z.object({
  q: searchText.refine(Boolean), scope: z.enum(["all","library","mutuals"]),
  collection: z.union([z.uuid(),z.literal("")]), circle: z.union([z.uuid(),z.literal("")]),
});
export const searchPageSize = 20;
