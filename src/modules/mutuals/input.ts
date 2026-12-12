import { z } from "zod";
import { communityName } from "../community-names";
import { creatorAccountUrl, platforms as creatorPlatforms } from "../creators/input";
import { directorySlug, directoryUrl } from "../directory/input";

export const mutualPlatforms = [...creatorPlatforms, "reddit", "discord"] as const;
export const mutualPlatform = z.enum(mutualPlatforms);
export const relationships = ["unknown", "following", "mutual", "former"] as const;
export const relationshipLabels = { unknown: "Unknown", following: "Following", mutual: "Mutual", former: "Former mutual" };

const publicHosts: Record<string, typeof mutualPlatforms[number]> = {
  "x.com": "x", "instagram.com": "instagram", "reddit.com": "reddit", "discord.com": "discord",
  "tumblr.com": "tumblr", "youtube.com": "youtube", "bsky.app": "bluesky", "twitch.tv": "twitch", "github.com": "github",
};
const accountHandle = z.string().trim().normalize().regex(/^[\p{L}\p{M}\p{N}_.:@-]{1,100}$/u)
  .refine((value) => !/\p{Default_Ignorable_Code_Point}/u.test(value) && /[\p{L}\p{N}]/u.test(value));

function nullable<T extends z.ZodType>(schema: T) {
  return z.union([z.literal("").transform(() => null), schema]);
}

const privateText = (limit: number) => nullable(z.string().max(limit * 4).refine((value) => !/\p{C}/u.test(value.replace(/[\n\r\t]/g, "")))
  .transform((value) => value.trim().normalize("NFC")).refine((value) => value.length > 0 && [...value].length <= limit));

export const approximateDate = nullable(z.string().regex(/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/).refine((value) => {
  const full = value.length === 4 ? value + "-01-01" : value.length === 7 ? value + "-01" : value;
  return !value.startsWith("0000") && z.iso.date().safeParse(full).success;
}, "Enter a year, year and month, or full date."));

const mutualDetails = z.object({
  nickname: nullable(communityName(100)), display_name: nullable(communityName(100)), recognition: privateText(500), notes: privateText(4000),
  relationship: z.enum(relationships), favorite: z.boolean(), follow_reason: privateText(500), discovery: privateText(500),
  avatar_description: privateText(500),
  followed_on: approximateDate, mutual_since: approximateDate,
}).refine(({ nickname, display_name }) => Boolean(nickname || display_name), "Enter a nickname or display name.");
export type MutualDetails = z.infer<typeof mutualDetails>;

export const mutualId = z.uuid();
export const mutualReference = directorySlug;

export function readMutualDetails(form: FormData) {
  return mutualDetails.safeParse({
    nickname: form.get("nickname") ?? "", display_name: form.get("display_name") ?? "",
    recognition: form.get("recognition") ?? "", notes: form.get("notes") ?? "",
    relationship: form.get("relationship") ?? "unknown", favorite: form.get("favorite") === "on",
    follow_reason: form.get("follow_reason") ?? "", discovery: form.get("discovery") ?? "",
    avatar_description: form.get("avatar_description") ?? "",
    followed_on: form.get("followed_on") ?? "", mutual_since: form.get("mutual_since") ?? "",
  });
}

const observationInput = z.object({
  nickname: nullable(communityName(100)), display_name: nullable(communityName(100)),
  handle: nullable(accountHandle), profile_url: z.string().max(2048).transform((value, ctx) => {
    if (!value) return null;
    const url = parseMutualAccount(value, "")?.url;
    if (url) return url;
    ctx.issues.push({ code: "custom", input: value, message: "Enter a public HTTPS profile URL." });
    return z.NEVER;
  }),
  avatar_description: privateText(500), recognition: privateText(500), reason: privateText(500),
  observed_on: approximateDate, bookmark_id: nullable(mutualId),
}).refine((record) => Boolean(record.nickname || record.display_name || record.handle || record.profile_url || record.avatar_description || record.recognition));
export type IdentityObservation = z.infer<typeof observationInput>;

export function readObservation(form: FormData) {
  const keys = Object.keys(observationInput.shape);
  return observationInput.safeParse(Object.fromEntries(keys.map((key) => [key, form.get(key) ?? ""])));
}

export const reminderTitle = privateText(120).pipe(z.string());

export function readReminderSchedule(form: FormData) {
  const title = reminderTitle.safeParse(form.get("title"));
  const day = z.iso.date().safeParse(form.get("day"));
  const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).safeParse(form.get("time"));
  const offset = z.string().regex(/^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/).safeParse(form.get("offset"));
  if (!title.success || !title.data || !day.success || !time.success || !offset.success || day.data.startsWith("0000")) return null;
  const due = new Date(`${day.data}T${time.data}:00${offset.data}`);
  return Number.isNaN(due.getTime()) ? null : { title: title.data, due };
}

export type MutualAccountInput = { platform: typeof mutualPlatforms[number]; handle: string | null; url: string | null; label: string | null };

export function parseMutualAccount(reference: string, provided: string, rawLabel = "", knownHandle = ""): MutualAccountInput | null {
  const input = reference.trim();
  if (!input || Buffer.byteLength(input) > 2048) return null;
  const label = nullable(communityName(100)).safeParse(rawLabel);
  const known = nullable(accountHandle).safeParse(knownHandle);
  const selected = provided === "" ? undefined : mutualPlatform.safeParse(provided).data;
  if (!label.success || !known.success || (provided && !selected)) return null;
  if (!/^https?:/i.test(input)) {
    const handle = accountHandle.safeParse(input).data;
    return selected && handle ? { platform: selected, handle, url: null, label: label.data } : null;
  }
  const parsed = directoryUrl(input);
  if (!parsed || !parsed.href.startsWith("https://")) return null;
  const url = new URL(parsed.href);
  if (url.port) return null;
  const host = url.hostname.replace(/^www\./, "");
  const inferred = Object.hasOwn(publicHosts, host) ? publicHosts[host] : host.endsWith(".tumblr.com") ? "tumblr" : "website";
  if (selected && selected !== inferred) return null;
  const platform = selected ?? inferred;
  if (platform === "reddit" || platform === "discord") {
    const pattern = platform === "reddit" ? /^\/(?:user|u)\/[a-zA-Z0-9_-]+\/?$/ : /^\/users\/[0-9]{17,20}\/?$/;
    if (!pattern.test(url.pathname)) return null;
    url.search = "";
    url.hash = "";
    url.hostname = host;
    url.pathname = url.pathname.replace(/\/$/, "");
    return { platform, handle: known.data, url: url.href, label: label.data };
  }
  const profile = creatorAccountUrl(platform, url.href);
  return profile ? { platform, handle: known.data, url: profile, label: label.data } : null;
}

