import { z } from "zod";
import { directorySlug } from "../directory/input";
import { reportTargets } from "../moderation/input";

export const shareKinds = ["resource","archive","fandom","creator","pack","lost"] as const;
export type ShareKind = typeof shareKinds[number];
export type ShareKey = { kind: ShareKind; key: string };
export type ShareRecord = ShareKey & { title: string; description: string; category: string };
export const shareTargets = { ...reportTargets, lost: { label: "Lost & Found", publicPath: "/lost-and-found/" } };
export const shareLayouts = { compact: { width:720,height:480 }, square: { width:1080,height:1080 }, landscape: { width:1200,height:630 } } as const;
export type ShareLayout = keyof typeof shareLayouts;
export type CardTheme = "light" | "dark";

export function shareKey(kind: unknown, key: unknown): ShareKey | null {
  const type = shareKinds.find((value) => value===kind);
  if (!type) return null;
  const value = (type==="lost" ? z.uuid() : directorySlug).safeParse(key);
  return value.success ? { kind:type, key:type==="lost" ? value.data.toLowerCase() : value.data } : null;
}

export function shareRecordPath(record: ShareKey) {
  return shareTargets[record.kind].publicPath + record.key;
}

export function shareCardPath(record: ShareKey, layout: ShareLayout, theme: CardTheme, download = false) {
  const params = new URLSearchParams({ layout,theme });
  if (download) params.set("download","1");
  return `/api/share/card/${record.kind}/${record.key}?${params}`;
}

export function cardOptions(params: URLSearchParams) {
  const layout = z.enum(["compact","square","landscape"]).safeParse(params.get("layout") ?? "landscape");
  const theme = z.enum(["light","dark"]).safeParse(params.get("theme") ?? "dark");
  return layout.success && theme.success ? { layout:layout.data, theme:theme.data, download:params.get("download")==="1" } : null;
}

export function socialShareLinks(title: string, url: string) {
  return [
    { label:"Bluesky", href:`https://bsky.app/intent/compose?${new URLSearchParams({ text:`${title}\n${url}` })}` },
    { label:"WhatsApp", href:`https://wa.me/?${new URLSearchParams({ text:`${title}\n${url}` })}` },
    { label:"Email", href:`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}` },
  ];
}
