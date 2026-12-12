import { tools } from "../app/(public)/tools/catalog";
import type { IconName } from "./ui/icon";

export type NavItem = { label: string; href: string; hint?: string; icon?: IconName };
export type NavGroup = NavItem & { families: string[]; items: NavItem[] };
export type ShellViewer = { signedIn: false; registrationOpen: boolean } | { signedIn: true; name: string; staff: boolean; unread?: boolean };

export const quickSaveHref = "/library?save=1";
const submitResource = { label: "Submit a resource", href: "/discover/submit", icon: "plus", hint: "Send a link for editorial review" } as const;
const importExport = { label: "Import and export", href: "/library/import", icon: "layers", hint: "Move your bookmarks in or out" } as const;

export const fandomNav = { label: "Fandoms", href: "/fandoms", icon: "chat", hint: "Explore curated communities" } as const;
export const starterPacksNav = { label: "Starter packs", href: "/starter-packs", icon: "layers", hint: "Browse curated discovery guides" } as const;

export const primaryNav: NavGroup[] = [
  { label: "Discover", icon: "discover", href: "/discover", families: ["/discover", "/categories", "/resources", "/fandoms", "/creators", "/starter-packs"], items: [
    { label: "Browse resources", href: "/discover", icon: "discover", hint: "Search the published directory" },
    fandomNav,
    { label: "Creator Directory", href: "/creators", icon: "account", hint: "Browse curated public creator accounts" },
    starterPacksNav,
    submitResource,
  ] },
  { label: "Archive", icon: "archive", href: "/archive", families: ["/archive", "/culture", "/lost-and-found"], items: [
    { label: "Browse Archive", href: "/archive", icon: "archive", hint: "Find sourced stories and timelines" },
    { label: "Insane Ratios", href: "/culture/ratios", icon: "ratio", hint: "Compare recorded engagement" },
    { label: "Hall of Fame", href: "/culture/hall-of-fame", icon: "flag", hint: "View NetLore vote rankings" },
    { label: "Internet Rewind", href: "/culture/rewind", icon: "clock", hint: "Browse dated events" },
    { label: "Graveyard", href: "/culture/graveyard", icon: "layers", hint: "Find removed source references" },
    { label: "Lost & Found", href: "/lost-and-found", icon: "search", hint: "Find and contribute recovery evidence" },
  ] },
  { label: "Library", icon: "library", href: "/library", families: ["/library", "/mutuals"], items: [
    { label: "Library inbox", href: "/library", icon: "bookmark", hint: "Open your private bookmarks" },
    { label: "Mutuals", href: "/mutuals", icon: "account", hint: "Open your private contacts" },
    { label: "My Orbit", href: "/mutuals/orbit", icon: "activity", hint: "Open your private relationship graph" },
    importExport,
  ] },
  { label: "Tools", icon: "tools", href: "/tools", families: ["/tools"], items: [
    { label: "All tools", href: "/tools", icon: "tools", hint: "Open the utility catalogue" },
    ...Object.entries(tools).map(([slug, { title, description }]): NavItem => ({
      label: title, href: `/tools/${slug}`, icon: slug.includes("bookmark") ? "bookmark" : slug.includes("timestamp") ? "clock" : "tools",
      hint: description,
    })),
  ] },
];

export const contributorsNav = { label: "Contributors", href: "/contributors", families: ["/contributors", "/u", "/suggestions"], icon: "account" } as const;
export const docsNav = { label: "Docs", href: "/docs", families: ["/docs"], icon: "docs" } as const;
export const homeNav = { label: "Home", href: "/", icon: "home" } as const;
const [discoverNav, archiveNav, workspaceNav, toolsNav] = primaryNav;
export const desktopNav = [
  { ...discoverNav, items: discoverNav.items.filter(({ href }) => href !== submitResource.href) },
  { ...archiveNav, items: archiveNav.items.filter(({ href }) => href !== "/culture/hall-of-fame") },
  { ...workspaceNav, label: "Workspace" },
  { label: "More", families: [...toolsNav.families, ...contributorsNav.families, ...docsNav.families],
    items: [{ ...toolsNav.items[0], label: "Tools Hub" }, contributorsNav, docsNav, submitResource] },
];
export const visibleDesktopNav: NavGroup[] = [
  discoverNav, archiveNav, workspaceNav, toolsNav,
  { label: "More", href: "/docs", families: [...contributorsNav.families, ...docsNav.families], items: [contributorsNav, docsNav] },
];
export const mobileMenuNav = [
  desktopNav[0], archiveNav, desktopNav[2], desktopNav[3],
];
export const sheetShortcuts: NavItem[] = [importExport, { label: "Mutuals", href: "/mutuals", icon: "account" }, submitResource];
export const mobileNav: (NavItem & { icon: IconName; families: string[] })[] = [
  { ...homeNav, icon: "home", families: ["/"] },
  { label: primaryNav[0].label, href: primaryNav[0].href, families: primaryNav[0].families, icon: "discover" },
  { label: "Save", href: quickSaveHref, families: [], icon: "plus" },
  { label: "Library", href: "/library", families: ["/library", "/mutuals"], icon: "library" },
];
export const legalNav: NavItem[] = [
  { label: "Privacy notice", href: "/privacy" }, { label: "Terms", href: "/terms" }, { label: "Rights requests", href: "/rights" },
  { label: "Community guidelines", href: "/community-guidelines" }, { label: "Licenses", href: "/licenses" }, { label: "Contact", href: "/contact" },
];

export function accountNav(viewer: ShellViewer): NavItem[] {
  if (!viewer.signedIn) return [
    { label: "Sign in", href: "/login" },
    ...(viewer.registrationOpen ? [{ label: "Create a local account", href: "/register" }] : []),
  ];
  return [
    { label: "Account", href: "/account" },
    { label: "Watchlist", href: "/account/watchlist" },
    { label: "Shared collections", href: "/library/shares" },
    { label: "Notifications", href: "/account/notifications" },
    { label: "Your suggestions", href: "/suggestions" },
    { label: "Account security", href: "/account/security" },
    { label: "Account data", href: "/account/data" },
    { label: "Browser extension", href: "/account/extensions" },
    ...(viewer.staff ? [{ label: "Staff console", href: "/admin" }] : []),
  ];
}

export function routeIsWithin(pathname: string, family: string) {
  return pathname === family || (family !== "/" && pathname.startsWith(`${family}/`));
}

export function siteLayout(pathname: string) {
  if (routeIsWithin(pathname, "/admin")) return "staff";
  if (routeIsWithin(pathname, "/library")) return "library";
  if (routeIsWithin(pathname, "/docs")) return "docs";
  if (pathname === "/graph") return "graph";
  if (routeIsWithin(pathname, "/tools")) return "tools";
  if (routeIsWithin(pathname, "/contributors") || routeIsWithin(pathname, "/u") || routeIsWithin(pathname, "/fandoms") || routeIsWithin(pathname, "/starter-packs")) return "community";
  if (pathname === "/") return "home";
  return "public";
}
