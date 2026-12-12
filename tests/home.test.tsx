import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { HomeContent } from "../src/app/(public)/home-content";
import { searchShortcut } from "../src/components/search-shortcut";
import { AppShell } from "../src/components/app-shell";
import { accountNav, contributorsNav, desktopNav, docsNav, legalNav, mobileMenuNav, mobileNav, primaryNav, routeIsWithin, sheetShortcuts, siteLayout } from "../src/components/site-nav";
import { readTheme, themeIsDark } from "../src/components/theme";
import { tools } from "../src/app/(public)/tools/catalog";

const router = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => router.pathname }));

test("the home shell provides a keyboard skip link to its main landmark", () => {
  router.pathname = "/";
  const html = renderToStaticMarkup(
    <AppShell theme="dark">
      <HomeContent directory={{ items: [], categories: [], nextCursor: null }} />
    </AppShell>,
  );
  const skipLink = html.match(/<a\b[^>]*href="(#.+?)"[^>]*>Skip to content<\/a>/);
  const main = html.match(/<main\b[^>]*id="([^"]+)"[^>]*>/);

  expect(main).not.toBeNull();
  expect(skipLink?.[1]).toBe(`#${main?.[1]}`);
  expect(main?.[0]).toContain('tabindex="-1"');
  expect(html).toMatch(/href="\/discover"[^>]*>Browse the directory<\/a>/);
  expect(html).toContain('action="/discover"');
  expect(html).toContain("There are no published resources yet.");
  expect(html).toContain('href="/docs"');
  expect(html).toMatch(/<button\b[^>]*aria-label="Dark mode"[^>]*aria-pressed="true"/);
  expect(html).toContain('aria-label="Mobile navigation"');
  expect(html).toContain('href="/library?save=1"');
  expect(html).toContain('aria-label="Search NetLore"');
  expect(html).toMatch(/<a\b[^>]*aria-label="NetLore home"[^>]*>\s*<span\b[^>]*class="brand-art"/);
  expect(html).toContain(`aria-keyshortcuts="${searchShortcut}"`);
});

test("unsupported or absent theme cookies fall back to system", () => {
  expect(readTheme("light")).toBe("light");
  expect(readTheme("dark")).toBe("dark");
  for (const value of ["system", "other", "", undefined]) {
    expect(readTheme(value)).toBe("system");
  }
});

test("both explicit appearances override the system choice; system can resolve after hydration", () => {
  expect(themeIsDark("light", true)).toBe(false);
  expect(themeIsDark("dark", false)).toBe(true);
  expect(themeIsDark("system", undefined)).toBeUndefined();
  expect(themeIsDark("system", true)).toBe(true);
  expect(themeIsDark("system", false)).toBe(false);
});

test("staff routes keep a separate chrome and role-specific links stay scoped", () => {
  router.pathname = "/admin/reviews";
  const html = renderToStaticMarkup(<AppShell theme="system" viewer={{ signedIn: true, staff: true, name: "Editor" }}><h1>Review queue</h1></AppShell>);
  expect(html).toContain("Review queue");
  expect(html).not.toContain('aria-label="Primary navigation"');
  expect(html).not.toContain('aria-label="Mobile navigation"');
  expect(html).toContain('aria-label="Staff account menu"');
  expect(html).toContain('aria-label="Open staff navigation"');
  expect(html).toContain('aria-label="Exit staff console"');
  expect(html.match(/<mask\b/g)).toHaveLength(1);
  expect(accountNav({ signedIn: false, registrationOpen: false }).map(({ href }) => href)).toEqual(["/login"]);
  expect(accountNav({ signedIn: true, staff: false, name: "Member" }).map(({ href }) => href)).not.toContain("/admin");
  expect(accountNav({ signedIn: true, staff: true, name: "Editor" }).map(({ href }) => href)).toContain("/admin");
});

test("every configured shell destination resolves to an existing route", () => {
  const hrefs = [contributorsNav.href, docsNav.href, ...[...mobileNav, ...sheetShortcuts, ...legalNav].map(({ href }) => href),
    ...primaryNav.flatMap(({ href, items }) => [href, ...items.map((item) => item.href)]),
    ...[...desktopNav, ...mobileMenuNav].flatMap(({ items }) => items.map(({ href }) => href)),
    ...accountNav({ signedIn: true, staff: true, name: "Editor" }).map(({ href }) => href),
    ...accountNav({ signedIn: false, registrationOpen: true }).map(({ href }) => href),
  ];
  for (const href of new Set(hrefs)) {
    let path = new URL(href,"http://netlore.test").pathname;
    if (path.startsWith("/tools/")) {
      expect(Object.hasOwn(tools,path.slice("/tools/".length))).toBe(true);
      path = "/tools/[slug]";
    }
    const app = new URL("../src/app/",import.meta.url);
    expect(["(public)","(account)",""].some((group) => existsSync(new URL(`${group ? `${group}/` : ""}${path.slice(1)}${path === "/" ? "" : "/"}page.tsx`,app))),href).toBe(true);
  }
  expect(routeIsWithin("/resources/mdn-web-docs","/resources")).toBe(true);
  expect(routeIsWithin("/library/collections/one","/library")).toBe(true);
  expect(routeIsWithin("/library-tricks","/library")).toBe(false);
});

test("desktop primary routes are visible, compact Card Nav is retained, and the mobile Dock stays labeled", () => {
  router.pathname = "/culture/rewind";
  const html = renderToStaticMarkup(<AppShell theme="dark"><h1>Internet Rewind</h1></AppShell>);
  const desktop = html.match(/<nav[^>]*aria-label="Primary navigation"[\s\S]*?<\/nav>/)?.[0] ?? "";
  const mobile = html.match(/<nav[^>]*aria-label="Mobile navigation"[\s\S]*?<\/nav>/)?.[0] ?? "";
  for (const label of ["Discover","Archive","Library","Tools","More"]) expect(desktop).toContain(`aria-label="${label} destinations"`);
  expect(desktop).toMatch(/data-sliding-active="true"[^>]*>.*?aria-label="Archive destinations"/);
  expect(html.match(/data-cardnav-card=""/g)).toHaveLength(4);
  for (const label of ["NetLore home", "Open menu", "Search NetLore", "Save a link", "Dark mode", "Account menu"]) {
    expect(html).toContain(`aria-label="${label}"`);
  }
  expect(html).toContain('aria-current="page"');
  expect(html).toContain('href="/library?save=1"');
  for (const label of ["Home", "Discover", "Save", "Library", "More"]) expect(mobile).toContain(`>${label}</span>`);
  expect(mobile).toContain('data-active="true"');
  expect(mobile).toContain('href="/library?save=1"');
});

test("the shared shell chooses presentation widths without changing destination URLs", () => {
  expect(siteLayout("/")).toBe("home");
  expect(siteLayout("/library/import")).toBe("library");
  expect(siteLayout("/docs/library")).toBe("docs");
  expect(siteLayout("/tools/url-cleaner")).toBe("tools");
  expect(siteLayout("/u/alice")).toBe("community");
  expect(siteLayout("/admin/settings")).toBe("staff");
  expect(siteLayout("/administrator")).toBe("public");

  router.pathname = "/library";
  const html = renderToStaticMarkup(<AppShell theme="light"><h1>Library</h1></AppShell>);
  expect(html).toMatch(/<main[^>]+data-layout="library"/);
  expect(html).not.toContain(`aria-keyshortcuts="${searchShortcut}"`);
});
