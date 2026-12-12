import { z } from "zod";
import { directorySlug, directoryUrl } from "../directory/input";
import { communityName, communityNames } from "../community-names";

export const platforms = ["x", "youtube", "twitch", "github", "instagram", "tumblr", "bluesky", "website"] as const;
export const classifications = ["artist","animator","fan-artist","manga-artist","creator","memes","news","translator","reviewer","analyst","commentator","educator","developer","streamer","curator","maintainer"] as const;
const hosts: Record<Exclude<typeof platforms[number], "website">, string> = {
  x: "x.com", youtube: "youtube.com", twitch: "twitch.tv", github: "github.com", instagram: "instagram.com", tumblr: "tumblr.com", bluesky: "bsky.app",
};
function secureUrl(value: string) {
  const url = directoryUrl(value);
  return url?.href.startsWith("https://") ? new URL(url.href) : null;
}
export function creatorAccountUrl(platform: typeof platforms[number], value: string) {
  const url = secureUrl(value);
  if (!url || url.port) return null;
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname;
  if (platform === "tumblr" && host !== hosts.tumblr && host.endsWith(".tumblr.com")) {
    if (path !== "/" || host.split(".").length !== 3) return null;
  } else if (platform !== "website") {
    if (host !== hosts[platform]) return null;
    const pattern = platform === "youtube" ? /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/?$/
      : platform === "bluesky" ? /^\/profile\/[a-zA-Z0-9.:%_-]+\/?$/ : /^\/[a-zA-Z0-9_.-]+\/?$/;
    if (!pattern.test(path) || /^\/(?:search|explore|home|login|settings|about|share|p|reel|reels|topics|topics\/.*|orgs|i|watch)\/?$/i.test(path)) return null;
  }
  url.search = "";
  url.hash = "";
  if (url.pathname !== "/") url.pathname = url.pathname.replace(/\/+$/, "");
  if (platform !== "website") url.hostname = host;
  if (["x","twitch","github","instagram","bluesky","tumblr"].includes(platform)) url.pathname = url.pathname.toLowerCase();
  return url.href;
}
const field = (max: number) => z.string().trim().min(1).max(max);
const comma = (value: string) => [...new Set(value.split(",").map((entry) => entry.trim()).filter(Boolean))];
const lines = (value: string) => value.split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split("|").map((part) => part.trim()));
export const creatorInput = z.object({
  title: communityName(100), summary: field(300), description: field(3000),
  aliases: communityNames(100, 8), classifications: z.array(z.enum(classifications)).min(1).max(10), tags: communityNames(60, 10),
  accounts: z.array(z.object({ platform: z.enum(platforms), url: field(2048), handle: field(100), primary: z.boolean(),
    observed: z.iso.date().refine((date) => date <= new Date().toISOString().slice(0,10)).nullable() })).min(1).max(8),
  evidence: z.array(z.object({ url: field(2048), note: field(400) })).min(1).max(8),
  links: z.array(z.object({ kind: z.enum(["fandom","resource","archive"]), slug: directorySlug })).max(24),
});
export function parseCreatorForm(form: FormData) {
  const read = (fieldName: string) => String(form.get(fieldName) ?? "");
  const input = creatorInput.safeParse({
    title: read("title"), summary: read("summary"), description: read("description"), aliases: comma(read("aliases")),
    classifications: comma(read("classifications")), tags: comma(read("tags")),
    accounts: lines(read("accounts")).map(([platform,url,handle,observed], index) => ({ platform,url,handle,observed: observed || null,primary: index === 0 })),
    evidence: lines(read("evidence")).map(([url,note]) => ({ url,note })),
    links: lines(read("links")).map(([kind,slug]) => ({ kind,slug })),
  });
  if (!input.success) return { error: "Check " + String(input.error.issues[0].path[0] ?? "the fields") + " and the listed input formats." } as const;
  return validateCreatorReferences(input.data);
}

export function validateCreatorReferences(input: z.infer<typeof creatorInput>) {
  const accounts = input.accounts.map((account) => ({ ...account, url: creatorAccountUrl(account.platform, account.url) }));
  const evidence = input.evidence.map((item) => ({ ...item, url: secureUrl(item.url)?.href ?? null }));
  if (accounts.some(({ url }) => !url) || evidence.some(({ url }) => !url)) return { error: "Use public HTTPS URLs that match the chosen platform and profile format." } as const;
  if (new Set(accounts.map(({ url }) => url)).size !== accounts.length) return { error: "Each account URL must be unique." } as const;
  return { payload: { ...input, accounts, evidence } } as const;
}
