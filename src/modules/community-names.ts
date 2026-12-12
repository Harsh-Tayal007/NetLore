import { z } from "zod";

export const normalizedCommunityName = (value: string) =>
  value.normalize("NFC").trim().replace(/ +/g, " ").toLowerCase();

export const communityName = (limit: number) => z.string().max(limit * 4)
  .refine((value) => !/[\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value), "Remove control or invisible formatting characters.")
  .transform((value) => value.trim().normalize("NFC")).refine((value) =>
  [...value].length <= limit && /[\p{L}\p{N}]/u.test(value) &&
  /^[\p{L}\p{M}\p{N} .&’'():!?+_·・-]+$/u.test(value), "Enter a name using letters, numbers and ordinary punctuation.");

export const communityNames = (limit: number, count: number) => z.array(communityName(limit)).max(count).refine((names) =>
  new Set(names.map(normalizedCommunityName)).size === names.length, "Names must be unique.");

export function suggestedCommunitySlug(value: string) {
  const name = value.trim().normalize("NFC");
  const romanized: Record<string, string> = { "銀魂": "gintama-jp", "万事屋": "yorozuya", "坂田銀時": "sakata-gintoki" };
  if (!name) return "";
  if (Object.hasOwn(romanized, name)) return romanized[name];
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-|-$/g, "") ||
    "community-" + [...name].slice(0, 10).map((point) => point.codePointAt(0)?.toString(36)).join("-");
}

