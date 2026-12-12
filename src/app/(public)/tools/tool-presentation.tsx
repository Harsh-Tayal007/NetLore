import type { ReactNode } from "react";
import { Icon, type IconName } from "../../../components/ui/icon";
import type { TopicKey } from "../../../content/docs";
import { isNetworkTool, networkTools, type NetworkTool } from "../../../modules/tools/network-report";
import { tools, type ToolSlug } from "./catalog";

export const toolCategories = {
  bookmarks: "Bookmarks and links", research: "Public research", text: "Text and data", time: "Time", math: "Calculators", network: "Network observations",
} as const;
export type ToolCategory = keyof typeof toolCategories;
export type UtilSlug = ToolSlug | NetworkTool;
type Identity = {
  category: ToolCategory; icon: IconName; tone: "blue" | "violet" | "green" | "amber";
  art: ReactNode; docs: TopicKey;
};

const identities = {
  "url-codec": { category:"bookmarks",icon:"code",tone:"violet",docs:"tools.url-codec",
    art:<><path d="m34 22-12 12 12 12m52-24 12 12-12 12M48 50l24-31"/><circle cx="49" cy="24" r="5"/><circle cx="73" cy="45" r="5"/></> },
  "url-parameters": { category:"bookmarks",icon:"edit",tone:"blue",docs:"tools.url-parameters",
    art:<><path d="M19 19h82M19 36h82M19 53h82"/><rect x="37" y="14" width="12" height="10" rx="2"/><rect x="73" y="31" width="12" height="10" rx="2"/><rect x="55" y="48" width="12" height="10" rx="2"/></> },
  "utm-builder": { category:"bookmarks",icon:"flag",tone:"green",docs:"tools.utm-builder",
    art:<><path d="M24 57V16c17-8 30 8 48 0v24c-18 8-31-8-48 0m48 9h19m-9-9v18"/><circle cx="88" cy="49" r="17"/></> },
  "qr-generator": { category:"bookmarks",icon:"grid",tone:"blue",docs:"tools.qr-generator",
    art:<><path d="M33 10h18v18H33zm38 0h18v18H71zM33 44h18v18H33zM59 34h12v13H59zm18 9h12m-12 8h12v11H77z"/><path d="M39 16h6v6h-6zm38 0h6v6h-6zM39 50h6v6h-6z"/></> },
  "profile-url-normalizer": { category:"research",icon:"account",tone:"violet",docs:"tools.profile-url-normalizer",
    art:<><rect x="15" y="13" width="90" height="46" rx="8"/><circle cx="37" cy="30" r="7"/><path d="M25 51c1-12 24-12 25 0m12-26h25m-25 12h16m3 9 6 6 11-14"/></> },
  "archive-lookup": { category:"research",icon:"archive",tone:"amber",docs:"tools.archive-lookup",
    art:<><path d="M17 15h58v12H17zm6 12v28h42M40 37h13"/><circle cx="82" cy="39" r="14"/><path d="m92 50 12 12M76 39h12m-6-6v12"/></> },
  "bulk-link-extractor": { category:"bookmarks",icon:"list",tone:"green",docs:"tools.bulk-link-extractor",
    art:<><path d="M14 17h28m-28 17h36m-36 17h26m23-17h21m-6-6 6 6-6 6M92 20h14m-14 14h14m-14 14h14"/><rect x="54" y="22" width="33" height="25" rx="4"/></> },
  "json-formatter": { category:"text",icon:"code",tone:"blue",docs:"tools.json-formatter",
    art:<><path d="M33 13h-7v15l-7 7 7 7v15h7m54-44h7v15l7 7-7 7v15h-7M43 23h30m-20 12h24m-34 12h32"/></> },
  "base64-codec": { category:"text",icon:"split",tone:"green",docs:"tools.base64-codec",
    art:<><rect x="12" y="20" width="35" height="33" rx="5"/><rect x="76" y="20" width="32" height="33" rx="5"/><path d="m20 43 8-16 9 16m-13-5h9m21-4h14m-5-5 5 5-5 5m22-10 14 15m0-15L85 44"/></> },
  "unicode-text": { category:"text",icon:"docs",tone:"violet",docs:"tools.unicode-text",
    art:<><path d="M16 55 37 15l20 40M26 40h23m20-19h34m-17-11v46m-8-21h17m-22 21h26"/><circle cx="60" cy="60" r="2"/></> },
  "text-diff": { category:"text",icon:"list",tone:"amber",docs:"tools.text-diff",
    art:<><path d="M18 18h29m-29 18h25m-25 18h29m26-36h29m-29 18h29m-29 18h29M54 36h12m-6-6v12"/><path d="M9 36h5m94 18h6"/></> },
  "url-cleaner": { category: "bookmarks", icon: "filter", tone: "violet", docs: "tools.url-cleaner",
    art: <><rect x="11" y="13" width="98" height="21" rx="5" /><path d="M23 24h25m9 0h12m10 0h16m-35 12v12m-5-5 5 5 5-5M25 57h42m10 0h13m6-5 10 10m0-10L96 62" /></> },
  "bookmark-converter": { category: "bookmarks", icon: "layers", tone: "blue", docs: "tools.bookmark-converter",
    art: <><path d="M18 14h30v43H18zm54 0h30v43H72zM27 25h12m-12 8h12m-12 8h12m41-16h14m-14 8h14m-14 8h14M50 36h20m-6-6 6 6-6 6" /></> },
  "duplicate-bookmarks": { category: "bookmarks", icon: "copy", tone: "green", docs: "tools.duplicate-bookmarks",
    art: <><rect x="18" y="25" width="57" height="32" rx="5" /><rect x="47" y="13" width="57" height="32" rx="5" />
      <path d="M57 24h32m-32 9h22M27 45h11m-11-10h11" /></> },
  "timestamp-converter": { category: "time", icon: "clock", tone: "blue", docs: "tools.timestamp-converter",
    art: <><circle cx="39" cy="33" r="21" /><circle cx="86" cy="41" r="17" /><path d="M39 20v13l8 5m39-9v12l-8 5M18 60h86" /></> },
  "ratio-calculator": { category: "math", icon: "ratio", tone: "amber", docs: "tools.ratio-calculator",
    art: <><path d="M19 56h85M28 56V34h16v22m13 0V21h16v35m13 0V12h13v44" /><path d="m22 23 40-11" strokeDasharray="3 4" /></> },
  "engagement-calculator": { category: "math", icon: "percent", tone: "violet", docs: "tools.engagement-calculator",
    art: <><path d="M28 53a32 32 0 1 1 64 0H28zm29-2 16-18" /><circle cx="57" cy="51" r="4" /><circle cx="54" cy="31" r="4" /><circle cx="78" cy="45" r="4" /></> },
  "website-status": { category: "network", icon: "activity", tone: "green", docs: "tools.network-observations",
    art: <><rect x="10" y="13" width="100" height="46" rx="6" /><path d="M17 41h18l9-15 9 24 11-19 7 9h28" /></> },
  "redirect-checker": { category: "network", icon: "split", tone: "amber", docs: "tools.network-observations",
    art: <><path d="M30 33h21m22 0h21M62 44v13" /><circle cx="21" cy="33" r="9" /><circle cx="62" cy="33" r="11" />
      <circle cx="102" cy="33" r="8" /><circle cx="62" cy="61" r="5" /></> },
  "website-metadata": { category: "network", icon: "docs", tone: "blue", docs: "tools.network-observations",
    art: <><rect x="16" y="12" width="88" height="47" rx="5" /><path d="M16 24h88m-77-6h1m6 0h1m6 0h1m12 16h36m-36 8h28m-28 8h33m-59-17h19v18H28z" /></> },
} as const satisfies Record<UtilSlug, Identity>;

export function toolPresentation(slug: UtilSlug) {
  const identity: Identity = identities[slug];
  const network = isNetworkTool(slug);
  return { ...identity, ...(network ? networkTools[slug] : tools[slug]), slug, href: `/tools/${slug}` as const,
    execution: network ? "approved-observations" as const : "browser" as const };
}

export const utilityCatalog = (Object.keys(identities) as UtilSlug[]).map(toolPresentation);
export type ToolPresentation = ReturnType<typeof toolPresentation>;

export function ToolArtwork({ tool }: { tool: Pick<ToolPresentation, "art" | "icon" | "tone"> }) {
  return <div className="utility-art" data-tone={tool.tone} aria-hidden="true">
    <svg viewBox="0 0 120 72" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
      focusable="false">{tool.art}</svg>
    <span className="utility-icon"><Icon name={tool.icon} size={21} /></span>
  </div>;
}
