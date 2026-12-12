import { directoryUrl } from "../directory/input";
import { creatorAccountUrl } from "../creators/input";
import { normalizePrivateUrl } from "../../shared/private-url";

export const linkBatchLimit = 250;
export const parameterLimit = 100;

export function toolUrl(input: string, stripTracking = false) {
  return normalizePrivateUrl(input.trim(),stripTracking)?.normalizedUrl ?? null;
}

export function loadParameters(input: string) {
  const parsed = toolUrl(input);
  if (!parsed) return null;
  const pairs = [...new URL(parsed).searchParams];
  if (pairs.length > parameterLimit || pairs.some(([key,value]) => /[=\r\n]/u.test(key) || /[\r\n]/u.test(value))) return null;
  return pairs.map(([key,value]) => `${key}=${value}`).join("\n");
}

export function replaceParameters(input: string, lines: string) {
  const parsed = toolUrl(input);
  if (!parsed) return null;
  const rows = lines.split(/\r\n|\n|\r/u).filter((line)=>line.length > 0);
  if (rows.length > parameterLimit || rows.some((line)=>!line.includes("="))) return null;
  const params = new URLSearchParams();
  for (const line of rows) {
    const separator = line.indexOf("=");
    params.append(line.slice(0,separator),line.slice(separator+1));
  }
  const [path,fragment] = splitFragment(parsed);
  return toolUrl(path.split("?",1)[0] + (params.size ? `?${params}` : "") + fragment);
}

function splitFragment(url: string): [string,string] {
  const hash = url.indexOf("#");
  return hash < 0 ? [url,""] : [url.slice(0,hash),url.slice(hash)];
}

export const utmKeys = ["utm_source","utm_medium","utm_campaign","utm_term","utm_content"] as const;

export function campaignLink(input: string, values: readonly string[]) {
  const url = toolUrl(input);
  if (!url || values.length !== utmKeys.length || values.slice(0,3).some((value)=>!value.trim()) ||
      values.some((value)=>value.length > 120 || /[\p{Cc}\p{Cs}]/u.test(value))) return null;
  const [path,fragment] = splitFragment(url);
  const separator = path.indexOf("?");
  const raw = separator === -1 ? [] : path.slice(separator+1).split("&").filter(Boolean);
  const replaced = new Set<string>(utmKeys);
  const kept = raw.filter((part) => !replaced.has(new URLSearchParams(part).keys().next().value?.toLowerCase() ?? ""));
  const campaign = new URLSearchParams();
  utmKeys.forEach((name,index) => {
    const value = values[index].trim();
    if (value) campaign.set(name,value);
  });
  return toolUrl((separator === -1 ? path : path.slice(0,separator)) + "?" + [...kept,String(campaign)].join("&") + fragment);
}

const profileRoutes = {
  "x.com": { platform:"x", path:/^\/[a-zA-Z0-9_]{1,15}\/?$/u, reserved:["home","search","explore","settings","messages","notifications","login","signup","compose","intent","i","about","tos","privacy","account","hashtag","share","download","jobs","premium","communities"] },
  "github.com": { platform:"github",path:/^\/[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?\/?$/u,
    reserved:["about","apps","collections","contact","codespaces","dashboard","enterprise","events","explore","features","issues","join","login","marketplace","new","notifications","orgs","pricing","pulls","search","security","settings","site","sponsors","topics","trending"] },
  // Handle lengths vary by script. Match the public URL shape without enforcing registration policy.
  "youtube.com": { platform:"youtube",path:/^\/(?:@[\p{L}\p{N}][\p{L}\p{M}\p{N}_.·-]{0,29}(?<![_.·-])|channel\/UC[A-Za-z0-9_-]{22})\/?$/u, reserved:[] },
  "instagram.com": { platform:"instagram",path:/^\/[a-zA-Z0-9_.]{1,30}\/?$/u,
    reserved:["about","accounts","api","direct","explore","p","reel","reels","stories","privacy","terms","developer","legal","web"] },
  "bsky.app": { platform:"bluesky",path:/^\/profile\/(?:[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+|did:plc:[a-z2-7]{24})\/?$/u,reserved:[] },
} as const;

export function normalizeProfile(input: string) {
  const parsed = toolUrl(input);
  if (!parsed) return null;
  const url = new URL(parsed);
  const host = url.hostname.replace(/^www\./u,"").replace(/^twitter\.com$/u,"x.com");
  if (url.port || !Object.hasOwn(profileRoutes,host)) return null;
  const rule = profileRoutes[host as keyof typeof profileRoutes];
  let path: string;
  try { path = decodeURIComponent(url.pathname); } catch { return null; }
  if (!rule.path.test(path) || (rule.reserved as readonly string[]).includes(path.split("/")[1].toLowerCase())) return null;
  url.hostname = host;
  url.protocol = "https:";
  return creatorAccountUrl(rule.platform,url.href);
}

export function archiveLookup(input: string) {
  const cleaned = directoryUrl(input.trim());
  if (!cleaned) return null;
  const url = new URL(cleaned.href);
  url.search = "";
  url.hash = "";
  return `https://web.archive.org/web/*/${url.href}`;
}

const closers = [["(",")"],["[","]"],["{","}"]] as const;

function stripPunctuation(candidate: string) {
  let value = candidate.replace(/[.,;:!]+$/u,"");
  for (const [open,close] of closers) {
    const balance = value.split(close).length - value.split(open).length;
    for (let count=0; count<balance && value.endsWith(close); count++) value=value.slice(0,-1);
  }
  return value.replace(/[.,;:!]+$/u,"");
}

export function extractLinks(text: string, stripTracking: boolean) {
  const unique = new Set<string>();
  let duplicates = 0;
  for (const [candidate] of text.matchAll(/https?:\/\/[^\s<>"'`]+/giu)) {
    const link = toolUrl(stripPunctuation(candidate),stripTracking);
    if (!link) continue;
    if (unique.has(link)) duplicates++;
    else if (unique.size === linkBatchLimit) return { urls:[...unique],duplicates,truncated:true };
    else unique.add(link);
  }
  return { urls:[...unique],duplicates,truncated:false };
}
