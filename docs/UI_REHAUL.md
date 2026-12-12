# NetLore UI rehaul: prompt for Codex

> Historical Phase 2.5 brief. [Phase 2.6](UI_REHAUL_V2.md) documents the existing baseline through 4F, and [UI Experience V3](UI_EXPERIENCE_V3.md) governs Phase 4.5 and later. Security, privacy, accessibility, and architectural requirements remain in force.

Dec 3, 2026 · @Harsh

Paste everything from "Mission" onward into Codex, or save this doc as `docs/UI_REHAUL.md` and tell Codex to follow it. It is UI-only: no change to data, auth or server logic.

## Mission

Rebuild the entire presentation layer of NetLore (Next.js App Router, TypeScript, Tailwind, PostgreSQL) so it looks designed, not generated, and so any user can find any feature in two clicks and understand how it works without leaving the page. Phases 0 to 2 are already done; this rehaul must not regress them.

**Read first, before changing anything:** `AGENTS.md`, `WORK_STATUS.md`, `package.json` scripts, `src/app/layout.tsx`, every `layout.tsx` under `src/app`, `src/app/globals.css`, the Tailwind config, and every file in `src/app/(public)`, `(account)` and `admin`. Then write an audit to `docs/ui-evidence/R0-audit.md` listing every route, every shared UI piece, and every raw color, font size or spacing value used outside tokens.

### Hard constraints

1. **UI only.** Do not edit `src/modules/**`, `migrations/**`, `src/app/api/**`, auth, RBAC, session or repository code, or any server action's logic. You may change how actions are called from the UI (form markup, labels, confirmation dialogs) but not what they do. If a UI need requires a data change, stop and list it under "Needs owner decision" in `WORK_STATUS.md`.
2. **Keep every route and URL.** Add new routes only where this document says so. Keep `sitemap.xml` correct and add the new docs routes to it.
3. **No fake data.** If a field does not exist (for example a resource's "last checked" before monitoring ships), show an honest "Not checked yet", never an invented value.
4. **Keep all existing tests green.** Update a test only when the visible text it asserts was deliberately changed, and say so in the checkpoint report.
5. **Accessibility is a gate, not a polish step:** WCAG 2.2 AA, keyboard-only operation, visible focus, 44 px touch targets on touch devices, `prefers-reduced-motion` respected, status never shown by color alone.
6. **Dependencies:** add only `@radix-ui/react-popover`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-dialog` and one icon package (`@phosphor-icons/react` or `@tabler/icons-react`; check it is tree-shakable under the server-component setup, and wrap it in one `src/ui/icon.tsx` so it can be swapped). Add `@playwright/test` and `@axe-core/playwright` as dev dependencies if missing. Nothing else without asking.
7. Do not touch the Next.js dev indicator, browser chrome or anything outside the app.

### What is wrong now (observed on the running app)

- Header content is narrower than page content, so the logo, navigation and page do not share one left edge. There is no single page container.
- Nearly every link is underlined and nearly every label is bold, so nothing has hierarchy. Navigation looks like a list of hyperlinks, not navigation.
- A raw `Theme: System` select sits in the header and takes space and attention for a rare action.
- Left rail is a flat list of links with no grouping, no active state and no dropdowns; the main column leaves large empty areas.
- `/admin` shows everything at once: session, database, uptime monitor, role assignments with raw `user_...` ids, a grant/revoke form and the registration switch. It must become several focused pages.
- `/account` shows a raw `user_...` id as the "profile handle", and a heap of links with no grouping or explanation.
- `/library` crams search, tag filter, new collection, select, edit, import/export and details into one narrow column.
- Buttons look like default browser buttons. There is no explanation anywhere of how a feature works, what it stores or what its limits are.
- Nothing is hidden or reorganised on small screens; the layout is the desktop layout shrunk.

## Design direction

NetLore is a **reference index for the internet**: a library catalogue crossed with a good field guide. Warm paper, near-black ink, one blue accent, hairline rules, type doing the work. Fonts stay IBM Plex Sans and IBM Plex Mono (already in the project); do not add another family.

**Signature motifs (use consistently, they are what makes it recognisable):**

1. **Index leaders.** Lists of things (categories, tools, docs contents) render like a book index: title, a dotted leader line, then a small mono tag on the right. Hidden on mobile where the tag drops under the title.
2. **Evidence line.** One mono line under each resource: host, status word with a shape, date. Only fields that really exist.
3. **Section mark.** Docs and long pages number sections with a small `§` anchor that appears on hover or focus.
4. **One accent.** Blue means clickable or selected, nothing else.

**Banned (reject in review):** gradients, glass or blur, glow, drop shadows on anything except popovers, pill buttons or pill tabs, cards in identical grids, icon-in-a-coloured-square, emoji, hover-lift, centered marketing hero, "Welcome to" copy, lorem ipsum, stock illustrations, bold on everything, underlines on navigation. Radius is 4 px for controls and 6 px for popovers and dialogs. Links are underlined only inside running prose.

### Tokens and base CSS

Put this in `src/app/globals.css` (merge with existing tokens, keep existing Tailwind token names such as `text-page`, `text-link`, `max-w-reading` working by pointing them at these variables, then migrate usages and remove the old names). Contrast of every text pair was computed at 4.5:1 or better; re-run a script in `scripts/check-contrast.mjs` and fail CI if a pair drops below it.

```css
:root, :root[data-theme="light"] {
  color-scheme: light;
  --bg: #F8F7F4;  --surface: #FFFFFF;  --surface-2: #F1EFEA;
  --ink: #191B1F; --ink-muted: #5F636B;
  --accent: #345BC4; --on-accent: #FFFFFF; --accent-tint: #E8EDFA;
  --ok: #1E7A46; --warn: #8A5A00; --bad: #B3261E;
  --rule: #DAD7CF; --control-border: #8A8D93;
  --pop-shadow: 0 8px 24px rgb(25 27 31 / .12);
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #121417;  --surface: #1A1D21;  --surface-2: #20242A;
  --ink: #E8E6E1; --ink-muted: #9A9EA6;
  --accent: #7C9CF0; --on-accent: #121417; --accent-tint: #1D2640;
  --ok: #5FC38A; --warn: #E0A83A; --bad: #F0847C;
  --rule: #2B2F36; --control-border: #6F737B;
  --pop-shadow: 0 8px 24px rgb(0 0 0 / .5);
}
:root { --header-h: 56px; --shell-max: 1200px; --gutter: 16px; }

html { background: var(--bg); color: var(--ink); font-size: 15px; line-height: 1.47;
       font-family: "IBM Plex Sans", system-ui, sans-serif; -webkit-text-size-adjust: 100%; }
body { margin: 0; }
.mono { font-family: "IBM Plex Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

/* One container for header, main and footer so every edge lines up */
.shell { max-width: var(--shell-max); margin-inline: auto; padding-inline: var(--gutter); }

/* Links: plain by default, underlined only in prose */
a { color: inherit; text-decoration: none; }
.prose a { color: var(--accent); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: .2em; }

/* Type */
.t-title { font-size: 30px; line-height: 36px; font-weight: 600; text-wrap: balance; margin: 0; }
.t-h2    { font-size: 20px; line-height: 28px; font-weight: 600; margin: 0; }
.t-meta  { font-size: 13px; line-height: 18px; color: var(--ink-muted); }
.t-label { font-size: 11.5px; line-height: 16px; font-weight: 500; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-muted); }

/* Controls */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 36px; padding: 0 14px;
       border: 1px solid var(--control-border); border-radius: 4px; background: var(--surface); color: var(--ink);
       font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer; }
.btn:hover { border-color: var(--ink); }
.btn-primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.btn-primary:hover { filter: brightness(1.08); border-color: var(--accent); }
.btn-ghost { background: transparent; border-color: transparent; }
.btn-ghost:hover { background: var(--surface-2); border-color: transparent; }
.btn-danger { color: var(--bad); border-color: var(--bad); }
.icon-btn { display: inline-grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: 4px;
            background: transparent; color: var(--ink); cursor: pointer; }
.icon-btn:hover { background: var(--surface-2); }
@media (pointer: coarse) { .btn, .icon-btn { min-height: 44px; min-width: 44px; } }

.field { display: grid; gap: 6px; }
.input { min-height: 40px; padding: 0 12px; border: 1px solid var(--control-border); border-radius: 4px;
         background: var(--surface); color: var(--ink); font: inherit; }
@media (pointer: coarse) { .input { min-height: 44px; font-size: 16px; } } /* 16px stops iOS zoom */

/* Index leaders */
.leader-list { list-style: none; margin: 0; padding: 0; }
.leader { display: flex; align-items: baseline; gap: 8px; padding: 10px 0; border-bottom: 1px solid var(--rule); }
.leader__fill { flex: 1; min-width: 16px; border-bottom: 1px dotted var(--control-border); transform: translateY(-.3em); }
.leader__tag { font-size: 12.5px; color: var(--ink-muted); white-space: nowrap; }
@media (max-width: 639px) {
  .leader { flex-wrap: wrap; } .leader__fill { display: none; } .leader__tag { width: 100%; }
}

/* Status chip: word + shape, never color alone */
.status { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
.status::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.status[data-state="ok"] { color: var(--ok); }
.status[data-state="warn"] { color: var(--warn); }
.status[data-state="warn"]::before { background: linear-gradient(90deg, currentColor 50%, transparent 50%); border: 1px solid currentColor; }
.status[data-state="bad"] { color: var(--bad); }
.status[data-state="unknown"] { color: var(--ink-muted); }
.status[data-state="unknown"]::before { background: transparent; border: 1px dashed currentColor; }
```

The one `linear-gradient` above draws the half-filled status dot; it is a shape, not decoration, and is the only gradient allowed.

Also build `src/ui/` as the only home of shared UI: `button`, `field`, `page-header`, `disclosure`, `status`, `empty-state`, `toast`, `info-tip`, `theme-toggle`, `site-header`, `mobile-bar`, `leader-list`. Pages compose these; pages never style raw elements.

## Theme toggle: animated sun and moon

Replace the `Theme` select everywhere with one icon button. Click flips light and dark. First visit follows the system setting; after a click the choice is stored in a cookie. The visual is driven by CSS from `html[data-theme]`, so there is no flash and no icon flicker on load. Render exactly one instance per page (in the header; the mobile menu sheet gets a text row "Appearance" that calls the same function, not a second SVG with the same mask id).

If the app sets a strict CSP, give the inline script a nonce or use `next/script` with `strategy="beforeInteractive"`; do not loosen the CSP.

**`src/app/layout.tsx` (head script runs before first paint):**

```tsx
const themeScript = `(function(){try{
  var m=document.cookie.match(/(?:^|; )nl-theme=(light|dark)/);
  var dark=m?m[1]==="dark":matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme=dark?"dark":"light";
}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
```

**`src/ui/theme-toggle.tsx`:**

```tsx
"use client";
import { useEffect, useId, useState } from "react";

type Theme = "light" | "dark";
const current = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null); // null until mounted
  const maskId = `nl-moon-${useId().replace(/:/g, "")}`;
  useEffect(() => setTheme(current()), []);

  function toggle() {
    const next: Theme = current() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.cookie = `nl-theme=${next}; path=/; max-age=31536000; samesite=lax`;
    setTheme(next);
  }

  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      onClick={toggle}
      aria-label="Dark mode"
      aria-pressed={theme === null ? undefined : theme === "dark"}
      title={theme === "dark" ? "Switch to light" : "Switch to dark"}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
        <mask id={maskId}>
          <rect width="24" height="24" fill="#fff" />
          <circle className="cut" cx="12" cy="12" r="6.5" fill="#000" />
        </mask>
        <g mask={`url(#${maskId})`}>
          <circle className="core" cx="12" cy="12" r="5" fill="currentColor" />
        </g>
        <g className="rays" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          {Array.from({ length: 8 }, (_, i) => (
            <line key={i} x1="12" y1="2" x2="12" y2="4.4" transform={`rotate(${i * 45} 12 12)`} />
          ))}
        </g>
      </svg>
    </button>
  );
}
```

**CSS (add to `globals.css`):**

```css
.theme-toggle .core, .theme-toggle .rays, .theme-toggle .cut {
  transform-origin: 12px 12px;
  transition: transform .45s cubic-bezier(.3, .7, .2, 1), opacity .25s ease;
}
.theme-toggle .cut  { transform: translate(14px, -14px); }   /* light: cut-out is off-canvas, full sun */
:root[data-theme="dark"] .theme-toggle .cut   { transform: translate(5px, -5px); }  /* crescent */
:root[data-theme="dark"] .theme-toggle .core  { transform: scale(1.3); }
:root[data-theme="dark"] .theme-toggle .rays  { transform: rotate(90deg) scale(.4); opacity: 0; }
.theme-toggle:active svg { transform: scale(.92); }
@media (prefers-reduced-motion: reduce) {
  .theme-toggle .core, .theme-toggle .rays, .theme-toggle .cut { transition: none; }
}
```

**Acceptance:** one click flips the theme with the sun rays folding away into a crescent (and back); reload keeps the choice; with no cookie the system setting wins; works by keyboard (Space and Enter); screen reader announces "Dark mode, toggle button, pressed"; no layout shift. An optional "Use system setting" link may live on the Account page, which deletes the cookie.

## Shell and navigation

Remove the left rail from public pages. New structure:

- **Top bar** (56 px, one `.shell` container): wordmark left; primary nav with click-to-open dropdowns; search; theme toggle; save button; account menu.
- **Library** and **Admin** keep their own side panels, but only inside their pages (they are workspaces, not site navigation).
- **Mobile (below 768 px):** top bar shows wordmark, search icon, theme toggle, menu button. A fixed **bottom bar** gives Home, Discover, Save (raised), Library, More. The menu button and More open the same sheet (Radix Dialog) with grouped links, Docs, Account, Appearance, legal links.
- Dropdowns open on click or Enter or arrow keys, close on Escape and outside click, move focus correctly (use Radix, do not hand-roll). Active section gets a 2 px underline bar and a heavier weight, not just a color.

Keep nav data in one file so header, sheet, docs sidebar and sitemap cannot drift. **Verify every `href` against the real route files before use;** the ones below are from the current sitemap and screenshots, and the rest are placeholders marked `TODO`.

**`src/ui/nav.ts`:**

```ts
export type NavLeaf = { label: string; href: string; hint?: string };
export type NavGroup = { label: string; href: string; items: NavLeaf[] };

// Categories should come from the database (use the existing category listing function), not be hard-coded.
export const PRIMARY_NAV: NavGroup[] = [
  { label: "Discover", href: "/discover", items: [
    { label: "Browse all resources", href: "/discover", hint: "Search and filter" },
    { label: "Submit a resource", href: "/discover/submit", hint: "Suggest a link for review" },
    // categories injected here at render time
  ]},
  { label: "Library", href: "/library", items: [
    { label: "Inbox", href: "/library", hint: "Unsorted bookmarks" },
    { label: "Import and export", href: "/library#import-export" }, // TODO real route
  ]},
  { label: "Tools", href: "/tools", items: [
    { label: "All tools", href: "/tools" },
    { label: "URL cleaner", href: "/tools/url-cleaner", hint: "Strip tracking" },
    { label: "Bookmark converter", href: "/tools/bookmark-converter" },
    { label: "Duplicate finder", href: "/tools/duplicate-bookmarks" },
    { label: "Timestamp converter", href: "/tools/timestamp-converter" },
    { label: "Ratio calculator", href: "/tools/ratio-calculator" },
    { label: "Engagement calculator", href: "/tools/engagement-calculator" },
  ]},
];
export const SECONDARY_NAV = [
  { label: "Contributors", href: "/contributors" },
  { label: "Docs", href: "/docs" },
];
```

**`src/ui/nav-dropdown.tsx`:**

```tsx
"use client";
import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icon";
import type { NavGroup } from "./nav";

export function NavDropdown({ group }: { group: NavGroup }) {
  const path = usePathname();
  const active = path === group.href || path.startsWith(group.href + "/");
  return (
    <Menu.Root>
      <Menu.Trigger className="nav-trigger" data-active={active || undefined}>
        {group.label}
        <Icon name="caret-down" size={14} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="menu" sideOffset={8} align="start" collisionPadding={12}>
          {group.items.map((it) => (
            <Menu.Item key={it.href + it.label} asChild>
              <Link href={it.href} className="menu-item">
                <span>{it.label}</span>
                {it.hint && <span className="menu-hint">{it.hint}</span>}
              </Link>
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
```

**`src/ui/site-header.tsx` (server component; the user object comes from the existing session helper):**

```tsx
import Link from "next/link";
import { PRIMARY_NAV, SECONDARY_NAV } from "./nav";
import { NavDropdown } from "./nav-dropdown";
import { ThemeToggle } from "./theme-toggle";
import { AccountMenu } from "./account-menu";   // dropdown: Account, Your suggestions, Security, Your data, Staff console (staff only), Sign out
import { SearchTrigger } from "./search-trigger"; // icon on mobile, field with "/" hint on desktop
import { MenuSheetButton } from "./menu-sheet";   // mobile only

export function SiteHeader({ user }: { user: { name: string; isStaff: boolean } | null }) {
  return (
    <header className="site-header">
      <div className="shell site-header__row">
        <Link href="/" className="wordmark" aria-label="NetLore home">Net<b>Lore</b></Link>
        <nav aria-label="Primary" className="site-nav max-md:hidden">
          {PRIMARY_NAV.map((g) => <NavDropdown key={g.label} group={g} />)}
          {SECONDARY_NAV.map((l) => <Link key={l.href} href={l.href} className="nav-link">{l.label}</Link>)}
        </nav>
        <div className="site-header__tools">
          <SearchTrigger />
          <ThemeToggle />
          <Link href="/library?save=1" className="btn btn-primary max-md:hidden">Save a link</Link>
          <span className="max-md:hidden"><AccountMenu user={user} /></span>
          <MenuSheetButton user={user} className="md:hidden" />
        </div>
      </div>
    </header>
  );
}
```

```css
.site-header { position: sticky; top: 0; z-index: 30; height: var(--header-h); background: var(--bg); border-bottom: 1px solid var(--rule); }
.site-header__row { display: flex; align-items: center; gap: 24px; height: 100%; }
.site-nav { display: flex; align-items: center; gap: 4px; flex: 1; }
.site-header__tools { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.wordmark { font-size: 19px; letter-spacing: -.01em; font-weight: 400; } .wordmark b { font-weight: 600; }
.nav-link, .nav-trigger { display: inline-flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 10px; border: 0; background: none;
  border-radius: 4px; font: inherit; font-weight: 500; color: var(--ink-muted); cursor: pointer; position: relative; }
.nav-link:hover, .nav-trigger:hover, .nav-trigger[data-state="open"] { color: var(--ink); background: var(--surface-2); }
.nav-trigger[data-active], .nav-link[aria-current="page"] { color: var(--ink); }
.nav-trigger[data-active]::after, .nav-link[aria-current="page"]::after { content: ""; position: absolute; left: 10px; right: 10px; bottom: -11px; height: 2px; background: var(--accent); }
.menu { min-width: 240px; padding: 6px; background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; box-shadow: var(--pop-shadow); }
.menu-item { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 4px; outline: none; cursor: pointer; }
.menu-item[data-highlighted] { background: var(--accent-tint); }
.menu-hint { font-size: 12.5px; color: var(--ink-muted); }

/* Mobile bottom bar */
.mobile-bar { position: fixed; inset: auto 0 0 0; z-index: 30; display: none; grid-template-columns: repeat(5, 1fr);
  background: var(--bg); border-top: 1px solid var(--rule); padding-bottom: env(safe-area-inset-bottom); }
@media (max-width: 767px) { .mobile-bar { display: grid; } body { padding-bottom: calc(56px + env(safe-area-inset-bottom)); } }
.mobile-bar a, .mobile-bar button { display: grid; justify-items: center; gap: 2px; min-height: 56px; padding-top: 8px; font-size: 11.5px; color: var(--ink-muted); background: none; border: 0; }
.mobile-bar [aria-current="page"] { color: var(--accent); font-weight: 600; }
.mobile-bar .save { color: var(--on-accent); }
.mobile-bar .save > span:first-child { display: grid; place-items: center; width: 40px; height: 40px; margin-top: -14px; border-radius: 4px; background: var(--accent); }
```

The footer (Privacy notice, Prototype terms, Rights requests) lives inside `.shell`, collapses to a single "Legal" group inside the More sheet on mobile, and is hidden from the page footer below 768 px.

## Docs system and info tips

Goal: every feature has a small **i** button. Hover (mouse) or click or tap or keyboard opens a short popover (title, two sentences, link). The link **How this works** opens the docs page and scrolls to the exact section, which flashes briefly. Docs content and tip text come from **one data file**, so tips cannot point to a section that does not exist.

**Routes to add:** `/docs` (index, contents list with index leaders), `/docs/[module]` (static, generated with `generateStaticParams`). Add them to `sitemap.xml`, link Docs in the header and footer, and give each docs page its own `<title>` and description.

**Modules and required sections** (write real content by reading the code; never invent behavior, and if something is unclear write it as a `TODO(owner)` and list it in `WORK_STATUS.md`):

| Module slug | Sections (ids) |
| --- | --- |
| `library` | `overview`, `saving`, `collections-tags`, `search`, `bulk-actions`, `import-export`, `privacy` |
| `discover` | `overview`, `browsing`, `submitting`, `review-and-revisions`, `voting`, `status-and-evidence` |
| `tools` | `overview`, `url-cleaner`, `bookmark-converter`, `duplicate-bookmarks`, `timestamp-converter`, `ratio-calculator`, `engagement-calculator` |
| `contributors` | `overview`, `applying`, `credits` |
| `account` | `overview`, `profile-handle`, `your-data`, `security`, `email-verification` |
| `staff` | `overview`, `review-queue`, `roles`, `registration`, `rights-requests`, `system-status` |
| `platform` | `privacy`, `terms`, `status-vocabulary`, `glossary` |

Each section has: summary (one sentence, used by the info tip), body paragraphs, optional numbered steps, optional limits, and a one-line privacy note stating what is stored and what is not.

**`src/content/docs/index.ts`:**

```ts
export type DocSection = {
  readonly id: string; readonly title: string; readonly summary: string;
  readonly body: readonly string[]; readonly steps?: readonly string[];
  readonly limits?: readonly string[]; readonly privacy?: string;
};
export type DocModule = { readonly slug: string; readonly title: string; readonly summary: string; readonly sections: readonly DocSection[] };

export const DOCS = [
  {
    slug: "library", title: "Library",
    summary: "Your private bookmarks, collections and tags.",
    sections: [
      { id: "overview", title: "What the library is", summary: "A private place to save, sort and find links. Nobody else can see it.", body: ["..."] },
      { id: "import-export", title: "Import and export", summary: "Bring bookmarks in from a browser file, or take them out as HTML, CSV or JSON.",
        body: ["..."], steps: ["Open Library, then Import and export.", "..."], limits: ["..."], privacy: "Files are read in your browser ... (state what is true)" },
    ],
  },
  // ...one object per module in the table above
] as const satisfies readonly DocModule[];

// Typed topic keys, e.g. "library.import-export". If this type does not compile, fall back to string and rely on the test below.
type Mod = (typeof DOCS)[number];
export type TopicKey = Mod extends infer M
  ? M extends { slug: infer S extends string; sections: readonly (infer X)[] }
    ? X extends { id: infer I extends string } ? `${S}.${I}` : never
    : never
  : never;

const index = new Map<string, { title: string; summary: string; href: string }>(
  DOCS.flatMap((m) => m.sections.map((s) => [`${m.slug}.${s.id}`, { title: s.title, summary: s.summary, href: `/docs/${m.slug}#${s.id}` }] as const)),
);
export function topicFor(key: TopicKey) {
  const t = index.get(key);
  if (t) return t;
  if (process.env.NODE_ENV !== "production") throw new Error(`Unknown docs topic: ${key}`);
  return { title: "Documentation", summary: "Read how this works.", href: "/docs" };
}
```

**`src/ui/info-tip.tsx`:** hover opens after 150 ms for mouse only; click or tap or Enter pins it open; click again, Escape or outside click closes it; touch never relies on hover.

```tsx
"use client";
import * as Popover from "@radix-ui/react-popover";
import Link from "next/link";
import { useRef, useState } from "react";
import { topicFor, type TopicKey } from "@/content/docs";
import { Icon } from "./icon";

export function InfoTip({ topic, label }: { topic: TopicKey; label?: string }) {
  const t = topicFor(topic);
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const later = (v: boolean, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(v), ms); };
  const mouse = (e: React.PointerEvent) => e.pointerType === "mouse";

  return (
    <Popover.Root open={open} onOpenChange={(v) => { if (!v) pinned.current = false; setOpen(v); }}>
      <Popover.Trigger asChild>
        <button
          type="button" className="info-btn" aria-label={`About ${label ?? t.title}`}
          onPointerEnter={(e) => mouse(e) && later(true, 150)}
          onPointerLeave={(e) => mouse(e) && !pinned.current && later(false, 150)}
          onClick={(e) => {
            e.preventDefault();              // stop Radix's own toggle; we manage pinning
            clearTimeout(timer.current);
            pinned.current = !(open && pinned.current);
            setOpen(pinned.current);
          }}
        >
          <Icon name="info" size={16} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="info-pop" side="bottom" align="start" sideOffset={6} collisionPadding={12}
          onOpenAutoFocus={(e) => { if (!pinned.current) e.preventDefault(); }}
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={(e) => mouse(e) && !pinned.current && later(false, 150)}
        >
          <p className="t-label" style={{ margin: 0 }}>{t.title}</p>
          <p style={{ margin: "4px 0 10px" }}>{t.summary}</p>
          <Link href={t.href} className="info-pop__link">How this works →</Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
```

```css
.info-btn { display: inline-grid; place-items: center; width: 24px; height: 24px; border: 0; border-radius: 50%; background: none; color: var(--ink-muted); cursor: pointer; vertical-align: middle; }
.info-btn:hover, .info-btn[data-state="open"] { color: var(--accent); background: var(--accent-tint); }
@media (pointer: coarse) { .info-btn { width: 44px; height: 44px; margin: -10px; } }
.info-pop { max-width: 280px; padding: 12px 14px; background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; box-shadow: var(--pop-shadow); font-size: 13.5px; line-height: 19px; }
.info-pop__link { color: var(--accent); font-weight: 500; text-decoration: underline; text-underline-offset: .2em; }
```

**Usage rules:** one tip beside every page title and one beside each non-obvious control group or setting. Never beside every label. Example: `<PageHeader title="Library" lede="Your private bookmarks." info={<InfoTip topic="library.overview" />} />`.

**Docs page: exact-section scroll and highlight.** Browsers scroll to `#id` natively, but `:target` does not update on client-side navigation, so add a small client helper and use `data-hit` for the flash:

```tsx
// src/ui/hash-highlight.tsx
"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function HashHighlight() {
  const pathname = usePathname();
  useEffect(() => {
    const apply = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      if (!el) return;
      el.scrollIntoView({ block: "start" });
      el.setAttribute("data-hit", "");
      setTimeout(() => el.removeAttribute("data-hit"), 1800);
    };
    apply();
    addEventListener("hashchange", apply);
    return () => removeEventListener("hashchange", apply);
  }, [pathname]);
  return null;
}
```

```tsx
// src/app/docs/[module]/page.tsx (essentials)
import { notFound } from "next/navigation";
import { DOCS } from "@/content/docs";
import { HashHighlight } from "@/ui/hash-highlight";

export function generateStaticParams() { return DOCS.map((m) => ({ module: m.slug })); }

export default async function DocModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const mod = DOCS.find((m) => m.slug === module);
  if (!mod) notFound();
  return (
    <div className="shell docs-layout">
      <DocsSidebar current={mod.slug} />   {/* desktop: sticky contents; mobile: <details> "On this page" */}
      <article className="docs-article prose">
        <h1 className="t-title">{mod.title}</h1>
        <p className="t-meta">{mod.summary}</p>
        {mod.sections.map((s) => (
          <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
            <h2 id={`${s.id}-h`} className="t-h2">
              <a href={`#${s.id}`} className="doc-anchor" aria-label={`Link to ${s.title}`}>§</a>{s.title}
            </h2>
            {s.body.map((p, i) => <p key={i}>{p}</p>)}
            {s.steps && <ol>{s.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>}
            {s.limits && <><h3 className="t-label">Limits</h3><ul>{s.limits.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
            {s.privacy && <p className="doc-privacy"><b>Privacy.</b> {s.privacy}</p>}
          </section>
        ))}
        <HashHighlight />
      </article>
    </div>
  );
}
```

```css
.doc-section { scroll-margin-top: calc(var(--header-h) + 16px); padding: 20px 0; border-top: 1px solid var(--rule); }
.doc-section[data-hit] { animation: nl-flash 1.8s ease-out; }
@keyframes nl-flash { from { background: var(--accent-tint); } to { background: transparent; } }
@media (prefers-reduced-motion: reduce) { .doc-section[data-hit] { animation: none; background: var(--accent-tint); } }
.doc-anchor { margin-left: -1.1em; padding-right: .3em; color: var(--ink-muted); opacity: 0; }
.doc-section h2:hover .doc-anchor, .doc-anchor:focus-visible { opacity: 1; }
@media (pointer: coarse) { .doc-anchor { opacity: 1; margin-left: 0; } }
.docs-layout { display: grid; grid-template-columns: 240px minmax(0, 680px); gap: 48px; padding-block: 32px; }
@media (max-width: 899px) { .docs-layout { grid-template-columns: 1fr; gap: 16px; } }
.doc-privacy { padding: 10px 12px; background: var(--surface-2); border-left: 2px solid var(--accent); border-radius: 0 4px 4px 0; }
```

Feature pages also get an inline **"How it works"** disclosure (see the page spec) so the explanation is available without leaving the page; the docs page is the long version.

## Page-by-page spec

### Feature page anatomy (every tool, every module landing page)

1. `PageHeader`: breadcrumb (desktop only; on mobile a single back link), `h1`, one-sentence lede, `InfoTip`, primary action on the right.
2. Work area above the fold: the form or list, nothing else.
3. **Progressive disclosure below it**, collapsed by default: `How it works` (summary plus link to the exact docs section), `Limits`, `Privacy`. Use native `<details>` so it works without JavaScript and is keyboard accessible.
4. Related links as an index-leader list.

```tsx
// src/ui/disclosure.tsx
export function Disclosure({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="disclosure" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="disclosure__body prose">{children}</div>
    </details>
  );
}
```

```css
.disclosure { border-top: 1px solid var(--rule); }
.disclosure summary { display: flex; align-items: center; justify-content: space-between; min-height: 44px; cursor: pointer; font-weight: 500; list-style: none; }
.disclosure summary::-webkit-details-marker { display: none; }
.disclosure summary::after { content: "+"; font-family: "IBM Plex Mono", monospace; color: var(--ink-muted); }
.disclosure[open] summary::after { content: "−"; }
.disclosure__body { padding: 0 0 16px; max-width: 680px; }
```

### Routes

| Route | Rehaul |
| --- | --- |
| `/` | Masthead is one sentence, a large search field, and three plain entry points (Discover, Library, Tools). Below: "Recently added" resources as a leader list and a compact category index in two columns. No hero art, no stats strip, no fake logos. |
| `/discover` | Header with search field and a text-tab row for categories (underline on active) instead of loose links. Results as rows: title, one-line description, evidence line (host, status word, date). "Submit a resource" becomes a primary button in the header. Empty and no-result states give one next step. |
| `/categories/[slug]`, `/resources/[slug]` | Category: title, count, rows. Resource: title block, canonical link with host emphasised, evidence line, claims and alternatives as plain tables with dates, history as a dated log, Save button, `InfoTip` on status and on each claim type. |
| `/library` | Workspace. Left panel (desktop): Inbox and collections as an index list with right-aligned counts, "New collection" as a ghost button. Main: one toolbar row (search field with `/` hint, `Filters` popover for tag and date, `Select` toggle, primary `Save a link`, `⋯` menu holding Import and export). Rows: letter-tile favicon, title, host and date in mono, tags as plain text; per-row actions in a `⋯` menu; "Bookmark details" opens a right drawer (Radix Dialog) instead of expanding in place. Mobile: collections become a button opening a sheet; toolbar collapses to search plus `⋯`. |
| `/tools` | Grouped index with leaders: **Bookmarks** (converter, duplicate finder, URL cleaner), **Time and numbers** (timestamp, ratio, engagement). Each row: name, leader, a mono tag "Runs in your browser". `InfoTip` on the group heading. |
| `/tools/[slug]` (six pages) | Feature page anatomy. Form with real labels and helper text, result region with `aria-live="polite"`, a copy button on every result, example input link ("Try an example"). Disclosures for How it works, Limits, Privacy. A status line stating "Nothing leaves your browser" only where code proves it. |
| `/contributors` | Plain explanation, current state (applications closed or open) as a status line, how credits work as a disclosure, link to suggest an improvement. |
| `/account` | Two-column definition list (Display name, Handle, Visibility, Email status) with edit links per row. If the handle is an auto id, show "No handle chosen" with a `Choose a handle` action instead of the raw id. Links grouped into sections: Profile, Contributions, Security, Your data; `Sign out` is a ghost button at the bottom. Add "Use system theme" link here. |
| `/admin/*` | Own layout with a left sidebar (Overview, Review queue, Resources, Reports, Contributors, Rights requests, Users and roles, Settings). **Overview** shows only a status table (Staff session, Database, Worker, External uptime monitor) using the status chip plus an `InfoTip`, plus queue counts. Move **Role assignments and grant/revoke** to a new `/admin/users` page showing display name and handle with the id in mono behind a copy button. Move **Local registration** to `/admin/settings`, and put `Close registration` behind a confirm dialog that states the consequence. A permanent amber "Staff console" strip keeps staff aware they are in admin. Admin sidebar becomes a select on mobile. |
| Auth pages (sign in, register, verify email) | Centered single column 400 px, no sidebar, same tokens, `InfoTip` on any non-obvious field. |
| Error, not-found, loading | One plain pattern: heading, one sentence, one action, request id in mono when available. Skeleton rows at real row height. |

### Hide or simplify on mobile (below 768 px unless noted)

Use `max-md:hidden` or CSS media queries. Check that the Tailwind version in the repo supports the `max-*` variants; if not, use plain CSS.

- Left rail and any right rail; page footer link row (moved into the More sheet).
- Breadcrumbs (replace by one back link), long ledes beyond one line, keyboard-shortcut hints, tooltips that only work on hover.
- Header: `Save a link` text button (bottom bar Save replaces it), primary nav, account dropdown (moved into the sheet).
- Library: density toggle, per-row secondary actions (kept under `⋯`), details expanders (use drawer), the tag filter field (inside `Filters`).
- Tables: columns that are not title or status (`hidden md:table-cell`); long hosts truncate in the middle.
- Leader lists: dotted fill hidden, tag drops under the title.
- Admin: sidebar to select, secondary stats, raw ids.
- Never hide: the page title, the primary action, status text, errors, or anything needed to complete a task. Hidden things must remain reachable in the sheet or a `⋯` menu.
- Also at all sizes: minimum 44 px touch targets on coarse pointers, 16 px input text, no horizontal scroll at 320 px.

## Work plan, gates and tests

Work in checkpoints, one at a time, in this order. After each: run the repo's lint, typecheck, unit test and build scripts (take names from `package.json`), run the Playwright suite, save screenshots to `docs/ui-evidence/<checkpoint>/` at 320, 375, 768 and 1280 px in both themes, update `WORK_STATUS.md`, and report. **Do not start the next checkpoint while a gate fails.**

| Checkpoint | Scope | Gate |
| --- | --- | --- |
| R0 Audit | Audit file, token map, list of raw values to migrate, list of needed `src/ui` parts | Audit committed; no code change |
| R1 Foundation | Tokens, base CSS, container, theme script and animated toggle, icon wrapper, `button`, `field`, `status`, `disclosure`, `page-header` | Toggle works and persists; contrast script passes; no flash on reload |
| R2 Shell | Site header, dropdowns, account menu, search trigger, mobile menu sheet, bottom bar, footer, remove left rail from public pages | Keyboard path through all menus; header and content share one left edge at every width; no horizontal scroll at 320 |
| R3 Docs | Docs data file with real content for all modules, `/docs` and `/docs/[module]`, sidebar, `InfoTip`, `HashHighlight`, sitemap entries, unit test for topics | Every `InfoTip` topic resolves; deep link lands on and flashes the exact section; docs indexable |
| R4 Discover | Home, `/discover`, categories, resource pages, submit flow | Rows show only real fields; empty and error states present; screenshots reviewed |
| R5 Library | Workspace layout, toolbar, filters popover, row menus, details drawer, import and export entry, save dialog | Every existing library capability still reachable; bulk select works by keyboard |
| R6 Tools | Tools index and six tool pages in the anatomy above | Each page has disclosures linked to its docs section; results announced to screen readers |
| R7 Account, Contributors, Auth | Account sections, handle prompt, contributors page, auth pages | No raw `user_` id shown as a handle; all forms labelled |
| R8 Admin | Split overview, users and roles, settings with confirm dialog, staff strip | Authorization behavior unchanged and covered by existing tests; destructive actions confirm |
| R9 Hardening | Mobile pass, axe on every route, reduced-motion pass, forced-colors check, final copy edit, remove unused CSS and old tokens | Zero axe violations of serious or critical impact; all gates green; before and after screenshot set |

### Tests to add

```ts
// tests/e2e/ui.spec.ts
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const ROUTES = ["/", "/discover", "/tools", "/tools/url-cleaner", "/contributors", "/docs", "/docs/library"];

for (const width of [320, 375, 768, 1280]) {
  test(`no horizontal scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ROUTES) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, route).toBeLessThanOrEqual(0);
    }
  });
}

test("theme toggle flips and persists", async ({ page }) => {
  await page.goto("/");
  const read = () => page.evaluate(() => document.documentElement.dataset.theme);
  const before = await read();
  await page.getByRole("button", { name: /dark mode/i }).click();
  const after = await read();
  expect(after).not.toBe(before);
  await page.reload();
  expect(await read()).toBe(after);
});

test("info tip deep-links to the exact docs section", async ({ page }) => {
  await page.goto("/tools/url-cleaner");
  await page.getByRole("button", { name: /about/i }).first().click();
  await page.getByRole("link", { name: /how this works/i }).click();
  await expect(page).toHaveURL(/\/docs\/tools#url-cleaner/);
  await expect(page.locator("#url-cleaner")).toBeInViewport();
});

test("primary nav is keyboard operable", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Tools" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: /URL cleaner/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: /URL cleaner/i })).toBeHidden();
});

for (const theme of ["light", "dark"]) {
  test(`axe clean in ${theme}`, async ({ page }) => {
    await page.addInitScript((t) => { document.cookie = `nl-theme=${t}; path=/`; }, theme);
    for (const route of ROUTES) {
      await page.goto(route);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
      expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical"), route).toEqual([]);
    }
  });
}
```

```ts
// src/content/docs/topics.test.ts (Vitest or the repo's runner): every topic used in the UI exists
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "./index";

const valid = new Set(DOCS.flatMap((m) => m.sections.map((s) => `${m.slug}.${s.id}`)));
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|mdx?)$/.test(p) ? [p] : []; });

test("every InfoTip topic resolves to a docs section", () => {
  const used = walk("src").flatMap((f) => [...readFileSync(f, "utf8").matchAll(/topic="([\w.-]+)"/g)].map((m) => m[1]));
  expect(used.length).toBeGreaterThan(0);
  expect(used.filter((t) => !valid.has(t))).toEqual([]);
});
```

### Definition of done

- Every route in the sitemap restyled; no raw hex colors or off-scale spacing outside the token file (add a lint or grep check).
- Every feature page has an info tip and a "How it works" disclosure pointing at a real docs section.
- No left rail on public pages; header, content and footer share one container.
- Sun and moon toggle is the only theme control.
- Mobile reviewed at 320 and 375 px with the hide rules above.
- All server logic, migrations and API handlers are byte-for-byte unchanged (show `git diff --stat` limited to those paths as proof).
- `WORK_STATUS.md` updated with a short list of what changed, what was deliberately left, and "Needs owner decision" items.

### How to report each checkpoint

Three parts only: what changed (files), evidence (test output summary and screenshot paths), open questions. No marketing language, no restating this prompt.
