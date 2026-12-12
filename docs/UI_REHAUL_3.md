# NetLore UI Rehaul Phase 3: Glass

Dec 12, 2026 · @Harsh

This is a Codex prompt that supersedes the visual rules of the phase 1 and phase 2 prompts. Paste from "Diagnosis" onward into Codex, or save it as `docs/UI_REHAUL_3.md`. Check the installed Tailwind version, read the existing `globals.css`, layout, header and card components first, and extend them rather than duplicating.

## Review Gate 1 implementation

- The existing R10–R17 baseline already supplies the search shortcut, semantic link styles, handle routes, theme and motion tokens, core controls, handbook rail, Home and Discover, Library and Tools, and the separate staff shell. Those workflows stay in use. The [Liquid UI 3.0 audit](UI_LIQUID_3.md) records the earlier Q1–Q10 work.
- R18 centralizes the blue and teal canvas, shell widths, glass, frosted tiles and fallbacks in the existing token and Liquid stylesheets. Blur is assigned to the shell and a small number of Discover surfaces. The app-level preference is scheduled for R25; the CSS already honors the OS preference and `html[data-glass="off"]`.
- R19 retains the existing Button, Field, InfoTip and StatCard contracts. SearchField, Select, ChipLink, Rail and SlidingNav cover the new controls. The visual indicator enhances the active semantics already present in the markup.
- R20 uses an inline desktop navigation at a measured header width of at least 928 CSS px, which fits the standard shell at a 1024 px viewport. Card Nav remains the compact desktop fallback. The mobile Dock and grouped More sheet retain their five destinations. The [brand production notes](branding.md) identify the supplied originals, derivatives and raster generation.
- R21 applies PageHero and EntryCard to the directory. Sort submits the GET form from the select, and the scrollable category rail uses static icons and clear scroll controls. Unknown availability remains visible in resource details. Grid and Compact retain their URL settings.

Visual, touch, browser accessibility and performance sign-off are owner checks. See the [release QA matrix](release-qa.md).

### Follow-up implementation

The subsequent owner brief authorized QG1–QG8 while Gate 1 visual review remained pending. Repeated cards use stable geometry and CSS edge illumination. The optional Border Glow wrapper flows with content. Desktop groups use unified Radix triggers with a shared open state. Resource details and Home use the shared hero patterns. Rewind uses grouped Timeline rows and a year rail. Account Appearance persists the reduce-glass choice before paint through a first-party preference cookie. [Current work status](../WORK_STATUS.md)

Desktop menu groups open after 120 ms of fine-pointer hover and allow 200 ms for the pointer to cross between the trigger and menu. Clicking or using the keyboard gives the menu focus and keeps it open until dismissal. Touch keeps tap navigation. Reduced glass suppresses the card spotlight and its pointer tracking. The interaction checks in both themes remain part of owner QA. [Current work status](../WORK_STATUS.md)

## Diagnosis

The UI looks blocky because every surface is the same opaque navy rectangle on a flat near-black page, cards sit inside cards with identical 1 px borders, and four different container widths make the left edges step from page to page. Glass cannot work until there is depth behind it. Fix the structure first, then add the glass.

Reviewed from five screenshots: Home, Discover (top and scrolled), Resource (Blender) and Internet Rewind, all in dark mode, desktop width.

### Systemic issues (these cause the blocky look)

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| S1 | Flat background, no depth. Page is near-black, cards are navy, nothing sits behind anything. | Every screen | High |
| S2 | Cards inside cards. Same border, same radius, same fill at each level. | Home "Suggested discoveries" wrapper; Rewind date groups hold boxed entries; Resource hero and panels | High |
| S3 | Container widths disagree, so edges do not line up. Header 1550 px wide, Discover hero 1520, Rewind hero 1400 but its content only 1100, Resource hero 1550. | Compare any two screenshots | High |
| S4 | Header does not blur. Page text shows through it and in the gap above it while scrolling. | Discover scrolled: the "Discover" heading is cut off above and behind the pill | High |
| S5 | Default blue underlined links remain. The link reset from phase 2 is missing or overridden. | "Browse the Archive", "Back to Discover", "Design & Creative Tools", "Source 1", Rewind date links, Home category links | High |
| S6 | No single button system. Resource action column has five styles: filled, outlined, outlined left-aligned ("Share"), borderless ("Vote", "Report"), small outlined ("Watch"). | Resource sidebar | High |
| S7 | Desktop navigation hidden behind a hamburger at 1900 px wide, with the logo centered. Users cannot see where anything is. | Header on every page | High |
| S8 | Page titles are styled differently: serif on Rewind, heavy tight sans on Home, medium sans on Discover and Resource. | All screens | Medium |
| S9 | Accent is not one color: periwinkle buttons, purple glow and border on the Home hero, blue tints elsewhere. | Home vs Discover | Medium |
| S10 | Everything is a rectangle with a similar radius. No pills, no rounded chips, no variation in shape language. | All screens | Medium |
| S11 | Motion and hover feedback are not visible in a still, but the layout has no layered shadows or highlights that would make hover meaningful. | All screens | Medium |

### Screen-specific issues and bugs

| # | Screen | Issue | Severity |
| --- | --- | --- | --- |
| B1 | Discover | Sort label wraps to "Sor / t" because its column is too narrow. | Bug |
| B2 | Discover | Category rail shows the native Windows scrollbar with arrow buttons. | Bug |
| B3 | Discover | Category tiles have uneven height ("Design & Creative Tools" wraps to two lines) and four of six use the same globe icon, so icons carry no meaning. | Medium |
| B4 | Discover | Monogram initials look wrong: AniList shows "AC", Anki "AA". They appear derived from the domain, not the title. | Medium |
| B5 | Discover | An "Unknown" status pill sits on every card. A pill that says nothing is noise. | Medium |
| B6 | Discover | Card footer actions (Visit, Save, Vote 0) are plain text with no hover shape, and Vote shows "0" as if it were a score. | Medium |
| B7 | Home | The orbit illustration (globe, orbiting icons, dashed lines) is generic and its purple glow clashes with the blue UI. | Medium |
| B8 | Home | Search field has no icon or placeholder, labelled above in a separate line, with two more buttons below it. Three controls compete. | Medium |
| B9 | Resource | Meta line jams the domain and "Last published" together with no separator. | Medium |
| B10 | Resource | Tiny "B" avatar next to a large title; hero is tall with empty space on the right. | Medium |
| B11 | Resource | "Availability: Unknown, No checks have been recorded" occupies a full card and looks broken. | Medium |
| B12 | Resource | Related discoveries all read "Resource ... Shares tags or categories", so nothing differentiates them. | Medium |
| B13 | Resource | URL keeps `#resource-vote` after arrival, and the page title starts under the header. | Low |
| B14 | Rewind | Date jump links are a wall of bare blue links in two wrapped rows, each repeating "year only". | High |
| B15 | Rewind | Year filter is an "All years" field plus a Filter button, so a choice needs two steps. | Medium |
| B16 | Rewind | Sub-navigation (Archive, Ratios, Hall of Fame, Internet Rewind, Graveyard, Lost & Found) is plain text tabs detached from the hero. | Medium |
| B17 | Rewind | Timeline entry is a tiny clock icon beside a boxed row inside a collapsible box. Date text on the right ("2022 Year only") is small and low contrast. | Medium |
| B18 | All | Browser tab icon is the generic globe, not the NetLore mark. | Low |

### Keep these, they work

- The serif display heading on Rewind, the mono domain line on entries, the logo tile, the Grid and Compact toggle, the category tile idea, and the `InfoTip` icon next to titles.
- The orbit hero concept can stay as an idea (a network of saved things), but redraw it in the new language (section on Home).

## Glass stance and layer model

Use real glass on the chrome and the few big feature surfaces, and use a cheap "frosted tint" on everything that repeats. Blurring every card looks muddy, hurts text contrast and drops frame rate on mid-range laptops and phones. Premium glass comes from five ingredients together; remove one and it reads as gray boxes again.

1. **Something worth blurring.** A fixed ambient background of soft blue and teal light behind the page. Without it, glass has nothing to refract.
2. **Translucent fill.** 55 to 75 percent opaque tinted surface, never pure white or pure black.
3. **Backdrop blur with saturation.** `blur(16px) saturate(160%)` on chrome, 10 to 12 px elsewhere.
4. **A lit edge.** 1 px border brighter at the top (`rgb(255 255 255 / .16)` to `.06`) plus an inset top highlight.
5. **Soft layered shadow.** Two shadows, one tight and one wide, tinted with the surface color, never a hard black.

### Layers

| Layer | What lives here | Treatment |
| --- | --- | --- |
| L0 Canvas | Page background, fixed | Base color plus three blurred light blobs and a fine noise |
| L1 Content | Text, lists, tables, timeline, docs prose | No surface. Text sits on the canvas, with hairline dividers |
| L2 Panel | Hero, sidebars, filter bar, stat tiles, resource action panel, empty states | Frosted tint with real blur, radius 20 to 24 |
| L2s Tile | Entry cards, category tiles, tool cards | Faux glass: translucent gradient fill, lit edge, no blur, radius 16 |
| L3 Float | Header, dropdowns, popovers, command palette, sheets, dialogs | Strongest glass: blur 16 to 24 px, saturate 160 percent, larger shadow |
| L4 Toast | Sonner toasts | Same as L3, smaller |

Cards inside cards are banned. A panel (L2) contains tiles (L2s) or plain content (L1), never another panel. Inside a panel use a quiet inset "well" (a darker fill, no border) or a hairline divider. Two levels at most.

### Shape language

- Pills (`999px`) for buttons, chips, tabs, segmented controls, status pills, the search trigger and the header itself.
- Radius 24 for panels, 16 for tiles and entry cards, 12 for inputs and menu items, 10 for small controls.
- Concentric rule: an inner radius equals the outer radius minus the padding between them, so nested corners stay parallel.
- One container width everywhere: `--container: 1200px` with 24 px gutters (16 px on mobile). The header, hero, content and footer all use it. Reading text uses `--reading: 720px` inside it.

### What this phase overrides

| Earlier rule | Now |
| --- | --- |
| Phase 2: no gradient page background | Allowed, but only the fixed ambient canvas below: blue and teal, no purple, no page-wide gradient wash |
| Phase 2: glow only via the Spotlight on Home and Tools | Keep. Glass edge light is a border and highlight, not a glow. Hue glow only behind the Home hero art |
| Phase 2: radius 6/8/12/16 | Replaced by 10/12/16/24/pill |
| Phase 2: shadows xs, sm, md | Replaced by the layered shadows below |
| Phase 2: `rounded-2xl` everywhere banned | Still banned. Each radius has a role |
| Phase 2: purple banned as brand color | Still banned. Remove the purple glow and border from Home |

Kept unchanged from phase 2: module hues and their contrast pairs, serif display headings (Newsreader), the docs registry as the single source, `Collapse`, the motion tokens, the 12 px text minimum, accessibility rules, and the rule that every number shown is real data.

## Glass design system

Add these tokens next to the phase 2 tokens (same file, same `data-theme` selectors). Where a name already exists, replace its value; keep the aliases `--brand`, `--muted`, `--line` pointing at the new values so old code keeps working.

### Tokens

```css
:root {
  --container: 1200px; --reading: 720px; --gutter: 24px;
  --r-sm: 10px; --r-field: 12px; --r-tile: 16px; --r-panel: 24px; --r-pill: 999px;
}
@media (max-width: 767px) { :root { --gutter: 16px; } }

html[data-theme="dark"] {
  --bg: #070A12;  --fg: #EEF2FA;  --muted: #A9B4CA;
  --accent: #8FA9F2;  --on-accent: #0B1020;
  --blob-1: rgb(63 99 216 / .30);  --blob-2: rgb(20 184 166 / .18);  --blob-3: rgb(79 123 255 / .14);
  --glass-panel: rgb(18 24 40 / .62);   --solid-panel: #121828;
  --glass-float: rgb(16 21 42 / .72);   --solid-float: #10152A;
  --tile-tint: rgb(15 21 38 / .55);     --tile-sheen: rgb(255 255 255 / .06);
  --edge-top: rgb(255 255 255 / .16);   --edge-bot: rgb(255 255 255 / .04);
  --hi: rgb(255 255 255 / .10);
  --divider: rgb(255 255 255 / .08);    --well: rgb(0 0 0 / .22);
  --shadow-1: 0 1px 2px rgb(0 0 0 / .35), 0 8px 24px -8px rgb(0 0 0 / .45);
  --shadow-2: 0 2px 4px rgb(0 0 0 / .35), 0 24px 56px -16px rgb(0 0 0 / .6);
  --noise-op: .05;
}
html[data-theme="light"] {
  --bg: #F2F5FB;  --fg: #101521;  --muted: #4A5568;
  --accent: #2B4FBB;  --on-accent: #FFFFFF;
  --blob-1: rgb(79 110 230 / .20);  --blob-2: rgb(20 184 166 / .14);  --blob-3: rgb(63 99 216 / .12);
  --glass-panel: rgb(255 255 255 / .62);  --solid-panel: #FFFFFF;
  --glass-float: rgb(255 255 255 / .78);  --solid-float: #FFFFFF;
  --tile-tint: rgb(255 255 255 / .62);    --tile-sheen: rgb(255 255 255 / 0);
  --edge-top: rgb(255 255 255 / .95);     --edge-bot: rgb(16 21 33 / .07);
  --hi: rgb(255 255 255 / .9);
  --divider: rgb(16 21 33 / .08);         --well: rgb(16 21 33 / .04);
  --shadow-1: 0 1px 2px rgb(16 21 33 / .06), 0 8px 24px -8px rgb(40 60 120 / .18);
  --shadow-2: 0 2px 4px rgb(16 21 33 / .06), 0 24px 56px -16px rgb(40 60 120 / .28);
  --noise-op: 0;
}
```

The module hue pairs from phase 2 stay. Use them only for small things (icon tiles, pills, active tab tint, chart marks), never as a large surface tint.

### Ambient canvas (the thing glass refracts)

Three soft blue and teal light areas, fixed behind everything, plus a faint grain. Radial gradients are cheap; do not use `filter: blur()` on large elements for this. Set the background on `html` or `body`, not on a wrapper, and do not put a `transform` on `body`.

```css
body { background: var(--bg); color: var(--fg); min-height: 100dvh; }
body::before {
  content: ""; position: fixed; inset: 0; z-index: -2; pointer-events: none;
  background:
    radial-gradient(60vmax 45vmax at 12% -8%,  var(--blob-1), transparent 60%),
    radial-gradient(50vmax 40vmax at 92% 8%,   var(--blob-2), transparent 62%),
    radial-gradient(55vmax 45vmax at 60% 108%, var(--blob-3), transparent 60%);
}
body::after {
  content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: var(--noise-op);
  background-size: 180px 180px;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .6 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
}
@media (max-width: 767px) { body::after { display: none; } }   /* grain off on phones */
```

No purple anywhere. If the owner later wants the page to feel more alive, add a 40 s `transform` drift to the blobs by moving them into three absolutely positioned divs; do not animate the gradients themselves, and stop the drift under `prefers-reduced-motion`.

### Surface classes

The lit edge is a masked pseudo-element so the translucent fill is not tinted by the border gradient.

```css
.glass, .glass-float, .glass-tile { position: relative; isolation: isolate; }
.glass::before, .glass-float::before, .glass-tile::before {
  content: ""; position: absolute; inset: 0; padding: 1px; border-radius: inherit; pointer-events: none;
  background: linear-gradient(180deg, var(--edge-top), var(--edge-bot));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor; mask-composite: exclude;
}

/* L2: hero, sidebars, filter bar, stat tiles, action panel, empty states */
.glass {
  border-radius: var(--r-panel); background: var(--glass-panel);
  -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%);
  box-shadow: var(--shadow-1), inset 0 1px 0 var(--hi);
}
/* L3: header, menus, popovers, palette, sheets, dialogs */
.glass-float {
  border-radius: var(--r-panel); background: var(--glass-float);
  -webkit-backdrop-filter: blur(22px) saturate(170%); backdrop-filter: blur(22px) saturate(170%);
  box-shadow: var(--shadow-2), inset 0 1px 0 var(--hi);
}
/* L2s: entry cards, category tiles, tool cards. Faux glass, no blur, safe to repeat 50 times */
.glass-tile {
  border-radius: var(--r-tile);
  background: linear-gradient(150deg, var(--tile-sheen), transparent 60%), var(--tile-tint);
  box-shadow: var(--shadow-1), inset 0 1px 0 var(--hi);
  transition: transform var(--dur-2) var(--ease-out), box-shadow var(--dur-2) var(--ease-out);
}
.glass-tile:hover { transform: translateY(-2px); box-shadow: var(--shadow-2), inset 0 1px 0 var(--hi); }

/* quiet inset area inside a panel, instead of a card inside a card */
.well { background: var(--well); border-radius: var(--r-field); padding: 12px 14px; }
.divider { border: 0; border-top: 1px solid var(--divider); margin: 16px 0; }
```

### Fallbacks, applied to the same classes

```css
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .glass { background: var(--solid-panel); } .glass-float { background: var(--solid-float); }
}
@media (prefers-reduced-transparency: reduce) {
  .glass { background: var(--solid-panel); -webkit-backdrop-filter: none; backdrop-filter: none; }
  .glass-float { background: var(--solid-float); -webkit-backdrop-filter: none; backdrop-filter: none; }
  .glass-tile { background: var(--solid-panel); }
  body::after { display: none; }
}
@media (forced-colors: active) {
  .glass, .glass-float, .glass-tile { border: 1px solid CanvasText; -webkit-backdrop-filter: none; backdrop-filter: none; background: Canvas; }
  .glass::before, .glass-float::before, .glass-tile::before { display: none; }
}
@media (prefers-reduced-motion: reduce) { .glass-tile:hover { transform: none; } }
```

### Tailwind mapping

If Tailwind v4, extend the existing `@theme inline` block with `--radius-panel: var(--r-panel); --radius-tile: var(--r-tile); --radius-field: var(--r-field); --shadow-glass: var(--shadow-1); --shadow-glass-lg: var(--shadow-2); --container-page: var(--container);`. If v3, add the same names under `theme.extend` pointing at the CSS variables. Use the class names above directly in markup (`className="glass p-6"`); do not rebuild glass from Tailwind utilities, so it stays one definition.

### Verified contrast

WCAG ratios computed against the worst-case canvas (a light area directly under the surface) with the fill composited on top; blur ignored, which only helps. Every pair passes 4.5.

| Surface | Dark: text / muted / accent | Light: text / muted / accent |
| --- | --- | --- |
| Canvas (no surface) | 10.43 / 5.61 / 5.09 | 11.76 / 4.85 / 4.61 |
| Panel | 13.78 / 7.41 / 6.72 | 15.56 / 6.42 / 6.10 |
| Float | 14.58 / 7.84 / 7.11 | 16.65 / 6.87 / 6.52 |
| Tile | 11.48 / 6.18 / 5.60 | 15.56 / 6.42 / 6.10 |

Text on the accent button fill: 8.23 in dark, 7.15 in light. Codex must add these pairs to the CI contrast test and re-run it after any token change; in particular, light `--muted` on bare canvas is only 4.85, so do not lighten it.

## Components

Build these in order. Each replaces an existing component of the same job; delete the old one when the last call site moves. All sample code is untested illustration: compile it, fix types, and match the real names in the codebase.

### 1. Header and shell

One floating glass pill, same width as the page container, with the full navigation visible from 1024 px up. The hamburger appears only below that. A progressive blur strip sits above the page so text never shows cut off behind the pill.

```tsx
// src/ui/site-header.tsx
export function SiteHeader({ isStaff }: { isStaff: boolean }) {
  return (
    <>
      <div className="header-fade" aria-hidden />
      <header className="site-header">
        <div className="site-header__bar glass-float">
          <Logo />                                   {/* new mark + wordmark, see the logo files */}
          <NavBar>{/* dropdown triggers and links built from NAV, as in phase 2 */}</NavBar>
          <div className="site-header__tools">
            <CommandPalette isStaff={isStaff} />
            <Link href="/library?add=1" className="btn btn-primary btn-sm"><Icon name="plus" size={16} /><span className="max-sm:hidden">Save a link</span></Link>
            <ThemeToggle />
            <AccountMenu />
            <MobileMenuButton className="lg:hidden" />
          </div>
        </div>
      </header>
    </>
  );
}
```

```css
.site-header { position: sticky; top: 12px; z-index: 50; width: min(var(--container), calc(100% - 2 * var(--gutter))); margin: 12px auto 0; }
.site-header__bar { display: flex; align-items: center; gap: 8px; height: 60px; padding: 0 10px 0 16px; border-radius: var(--r-pill); }
.site-header__tools { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.header-fade { position: fixed; inset: 0 0 auto 0; height: 92px; z-index: 40; pointer-events: none;
  -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
  -webkit-mask-image: linear-gradient(#000 35%, transparent); mask-image: linear-gradient(#000 35%, transparent); }
.site-nav { display: none; margin-left: 12px; }
@media (min-width: 1024px) { .site-nav { display: flex; } }       /* was md; show the nav at 1024 */
.page { width: min(var(--container), calc(100% - 2 * var(--gutter))); margin-inline: auto; padding-block: 32px 96px; }
```

Every page content wrapper, the hero, the footer and the header use `.page` or the same width formula. Delete every other `max-w-*` page wrapper (the 1100 px Rewind column and the 1520 px Discover wrapper are the offenders). Reading pages put a `--reading` column inside `.page`. Note: `backdrop-filter` on the header bar makes it a containing block for fixed descendants, so Radix menus and sheets must stay in portals.

### 2. One sliding indicator hook, three uses

The header nav, route sub-tabs and segmented controls share one hook. It replaces the phase 2 `NavBar` effect and its underline.

```tsx
// src/ui/use-sliding-indicator.ts
"use client";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
const useIso = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function useSlidingIndicator(ref: RefObject<HTMLElement | null>, deps: unknown[]) {
  const started = useRef(false);
  useIso(() => {
    const el = ref.current; if (!el) return;
    const place = () => {
      const a = el.querySelector<HTMLElement>("[data-active],[aria-selected='true'],[aria-current='page']");
      el.style.setProperty("--ind-o", a ? "1" : "0");
      if (!a) return;
      el.style.setProperty("--ind-x", `${a.offsetLeft}px`);
      el.style.setProperty("--ind-w", `${a.offsetWidth}px`);
    };
    place();
    if (!started.current) { started.current = true; requestAnimationFrame(() => el.setAttribute("data-ready", "")); }  // glide only after first placement
    const ro = new ResizeObserver(place); ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
```

```css
.slider { position: relative; display: inline-flex; align-items: center; gap: 2px; }   /* the container must be positioned */
.slider.track { padding: 4px; border-radius: var(--r-pill); background: var(--well); box-shadow: inset 0 0 0 1px var(--divider); }
.slider__ind { position: absolute; top: 4px; bottom: 4px; left: 0; width: var(--ind-w, 0); transform: translateX(var(--ind-x, 0)); opacity: var(--ind-o, 0);
  border-radius: var(--r-pill); background: color-mix(in srgb, var(--accent) 18%, transparent); box-shadow: inset 0 1px 0 var(--hi); pointer-events: none; }
.site-nav.slider .slider__ind { top: 0; bottom: 0; }
.slider[data-ready] .slider__ind { transition: transform var(--dur-3) var(--ease-out), width var(--dur-3) var(--ease-out), opacity var(--dur-2); }
.slider__item { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; border: 0; background: none; border-radius: var(--r-pill);
  font: 600 14px/1 var(--font-sans); color: var(--muted); cursor: pointer; white-space: nowrap; transition: color var(--dur-1); }
.slider__item:hover { color: var(--fg); }
.slider__item[data-active], .slider__item[aria-selected="true"], .slider__item[aria-current="page"] { color: var(--accent); }
```

In the header, give `NavBar` the classes `site-nav slider`, call `useSlidingIndicator(ref, [pathname])`, and give each trigger and link the class `slider__item` with `data-active` when its module matches the route. Delete the old `.nav-ind` underline rules.

```tsx
// src/ui/segmented.tsx   (Grid/Compact, Library views, Admin filters)
"use client";
import { useRef } from "react";
import { Icon } from "./icon";
import { useSlidingIndicator } from "./use-sliding-indicator";

export function Segmented<T extends string>({ items, value, onChange, label }:
  { items: { value: T; label: string; icon?: IconName }[]; value: T; onChange: (v: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useSlidingIndicator(ref, [value]);
  return (
    <div ref={ref} role="tablist" aria-label={label} className="slider track">
      <span className="slider__ind" aria-hidden />
      {items.map((i) => (
        <button key={i.value} type="button" role="tab" aria-selected={value === i.value} className="slider__item" onClick={() => onChange(i.value)}>
          {i.icon && <Icon name={i.icon} size={16} />}{i.label}
        </button>
      ))}
    </div>
  );
}
```

Route sub-navigation (Archive, Ratios, Hall of Fame, Internet Rewind, Graveyard, Lost & Found) uses the same markup as a `<nav class="slider track">` of `Link`s with `aria-current="page"`, sitting directly under the hero inside the same container, and scrolls horizontally as a rail on mobile.

### 3. One button system

Every button and button-like link uses `.btn`. No other button class may exist. Rules: pill shape, one primary per group, equal heights in a group, icons 18 px, full-width stacks center their label.

```css
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 44px; padding: 0 20px; border-radius: var(--r-pill); border: 0;
  font: 600 15px/1 var(--font-sans); white-space: nowrap; cursor: pointer; color: var(--fg);
  background: var(--glass-panel); box-shadow: inset 0 0 0 1px var(--divider), inset 0 1px 0 var(--hi);
  -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
  transition: background-color var(--dur-1), box-shadow var(--dur-1), transform var(--dur-1) var(--ease-out), color var(--dur-1); }
.btn:hover { background: color-mix(in srgb, var(--accent) 12%, var(--glass-panel)); }
.btn:active { transform: scale(.97); }
.btn-sm { height: 36px; padding: 0 14px; font-size: 14px; }
.btn-lg { height: 52px; padding: 0 26px; font-size: 16px; }
.btn-block { width: 100%; }
.btn-primary { color: var(--on-accent); background: var(--accent); box-shadow: inset 0 1px 0 rgb(255 255 255 / .35), 0 6px 18px -6px color-mix(in srgb, var(--accent) 60%, transparent); -webkit-backdrop-filter: none; backdrop-filter: none; }
.btn-primary:hover { background: color-mix(in srgb, var(--accent) 88%, #fff); }
.btn-ghost { background: transparent; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; color: var(--muted); }
.btn-ghost:hover { background: var(--well); color: var(--fg); }
.btn-danger { color: var(--on-accent); background: var(--danger); }
.btn-icon { width: 44px; padding: 0; } .btn-icon.btn-sm { width: 36px; }
.btn[disabled], .btn[aria-busy="true"] { opacity: .6; pointer-events: none; }
```

Mobile: buttons keep 44 px height; in a hero the two CTAs go full width and stack.

### 4. Search field and inputs

One pill search field with the icon inside, a real placeholder, a keyboard hint and the submit button inside the pill, so the separate "Search" button disappears. Selects apply on change; remove "Apply" and "Filter" buttons everywhere a filter is a single choice.

```tsx
// src/ui/search-field.tsx
export function SearchField({ action, name = "q", defaultValue, placeholder = "Search resources, tags, domains…", label = "Search published resources" }:
  { action: string; name?: string; defaultValue?: string; placeholder?: string; label?: string }) {
  return (
    <form action={action} role="search" className="searchfield glass">
      <label htmlFor={`sf-${name}`} className="sr-only">{label}</label>
      <Icon name="search" size={18} className="searchfield__icon" />
      <input id={`sf-${name}`} name={name} defaultValue={defaultValue} placeholder={placeholder} className="searchfield__input" autoComplete="off" />
      <button type="submit" className="btn btn-primary btn-sm">Search</button>
    </form>
  );
}
```

```css
.searchfield { display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 8px 0 18px; border-radius: var(--r-pill); }
.searchfield__icon { color: var(--muted); flex: none; }
.searchfield__input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: var(--fg); font: 400 16px var(--font-sans); }
.searchfield__input::placeholder { color: var(--muted); }
.searchfield:focus-within { box-shadow: var(--shadow-1), 0 0 0 3px color-mix(in srgb, var(--accent) 30%, transparent); }
.input, .select { height: 44px; padding: 0 14px; border-radius: var(--r-field); border: 0; background: var(--well); color: var(--fg); font: 400 16px var(--font-sans); box-shadow: inset 0 0 0 1px var(--divider); transition: box-shadow var(--dur-1); }
.input:focus-visible, .select:focus-visible { outline: 0; box-shadow: inset 0 0 0 1px var(--accent), 0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent); }
.field-label { display: block; margin-bottom: 6px; color: var(--muted); font: 600 13px var(--font-sans); white-space: nowrap; }   /* nowrap fixes the "Sor / t" wrap */
```

For selects use the Radix `Select` styled as `.select` with a `.glass-float` listbox, or a native `<select>` with `appearance: none` and an inline caret; either way the value submits on change (`router.replace` with the new search params, wrapped in `startTransition`). Input text stays 16 px so iOS does not zoom.

## Route by route

Every route sits in `.page`, starts with the header and either `PageHero` or the Home hero, and keeps content on the canvas (L1) with glass only where the layer table says. Ids in brackets point to the diagnosis.

| Route | Layout | What changes | Fixes |
| --- | --- | --- | --- |
| Home | Glass hero, entry grid straight on the canvas, categories rail, slim contribute strip | New hero below. Remove the orbit art and the purple glow. Remove the "Suggested discoveries" wrapper card; show a heading row and the `EntryCard` grid directly. Search becomes `SearchField`; the two buttons become one primary and one glass | S1, S2, S8, S9, B7, B8 |
| Discover | `PageHero` with three stat tiles, sticky filter bar, category rail, entry grid | Filter bar holds search, sort `Select` (applies on change) and the Grid and Compact `Segmented`. "Browse the Archive" moves into the hero actions as a ghost button. Stat tiles show real counts | S3, S5, B1, B2, B3, B4, B5, B6 |
| Resource detail | `PageHero` with large monogram tile, two columns below | Back chip replaces the underlined link. Meta line reads `domain · Last published 11 Dec 2026`. Left column: summary, evidence, availability, related. Right column: the sticky action panel | S5, S6, B9, B10, B11, B12, B13 |
| Internet Rewind and the other culture pages | `PageHero`, sub-tabs, jump rail, timeline with a right-hand info panel | Timeline v2. The right column (280 px, sticky) holds an "About this archive" glass panel with the `InfoTip` text, entry count, and a Suggest an entry button, so the right side is never empty | S2, S3, B14, B15, B16, B17 |
| Library | Split view: list panel left, details panel right | One glass list panel with hairline row dividers (not a tile per row); details in a glass panel; bulk toolbar slides in on selection; details open as a bottom sheet on phones. Stat tiles from real counts | S2, S6 |
| Tools and tool pages | Tool tile grid; two panes per tool | Tool tiles are `glass-tile` with an icon tile and the Spotlight from phase 2 (the only permitted glow). Tool page: input glass panel left, result panel right, stacked on mobile | S6 |
| Contributors and profile | Rows on one glass panel; profile hero with stat tiles | Monogram tile, handle, score meter. Profile never shows the raw `user_...` id | phase 2 bug 3 |
| Docs | TOC grid of `glass-tile`s, sticky rail, article on the canvas | Article text stays on the canvas (L1). Code blocks and callouts use `.well` and a tinted `glass-tile`. The rail is plain text with an accent line, no panel | S1 |
| Admin | Glass sidebar, stat tiles, split queues, Timeline v2 audit | Sidebar is one `glass` panel; icons only below 1024 px. Warn tone on stat tiles above thresholds | S2 |
| Login, signup | Centered `glass` card on the canvas, side panel on desktop | The one place centering is right | S1 |
| 404 and error | Serif title, search field, two links | Same canvas, same line art | S1 |
| Footer | No box. Hairline divider on top, three link columns, one row on mobile | Remove any card around the footer | S2 |

### Home hero

Left: eyebrow, serif display headline (keep the owner's current wording, "Your corner of the internet."), lede, a `SearchField`, and two buttons (primary "Browse the directory", glass "Open your library"). Right: three real entry tiles stacked and slightly offset, with a gentle pointer tilt on desktop. The whole hero is one `.glass` panel with the blue-teal glow behind the stack. It replaces the orbit illustration; the idea of a network of saved things now lives in the logo mark.

```tsx
// src/ui/hero-stack.tsx
"use client";
export function HeroStack({ children }: { children: React.ReactNode }) {
  const set = (el: HTMLElement, rx: string, ry: string) => { el.style.setProperty("--rx", rx); el.style.setProperty("--ry", ry); };
  return (
    <div className="herostack"
      onPointerMove={(e) => { if (e.pointerType !== "mouse") return; const r = e.currentTarget.getBoundingClientRect();
        set(e.currentTarget, `${((e.clientY - r.top) / r.height - .5) * -6}deg`, `${((e.clientX - r.left) / r.width - .5) * 8}deg`); }}
      onPointerLeave={(e) => set(e.currentTarget, "0deg", "0deg")}>
      <div className="herostack__inner">{children}</div>
    </div>
  );
}
```

```css
.homehero { display: grid; gap: 32px; padding: clamp(24px, 5vw, 56px); }
@media (min-width: 1024px) { .homehero { grid-template-columns: minmax(0, 1.1fr) minmax(0, .9fr); align-items: center; } }
.homehero::after { content: ""; position: absolute; z-index: -1; right: -8%; top: 10%; width: 55%; aspect-ratio: 1; pointer-events: none;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 24%, transparent), transparent); }
.herostack { perspective: 1000px; }
.herostack__inner { display: grid; gap: 12px; transform: rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)); transform-style: preserve-3d; transition: transform var(--dur-3) var(--ease-out); }
@media (min-width: 1024px) {
  .herostack__inner > * { margin-left: calc(var(--k, 0) * 28px); transform: translateZ(calc(var(--k, 0) * 14px)); }
}
@media (max-width: 767px) { .herostack__inner > :nth-child(n + 3) { display: none; } .homehero::after { display: none; } }
@media (prefers-reduced-motion: reduce) { .herostack__inner { transform: none !important; } }
```

Each child is an `EntryCard` from the database with `style={{ "--k": i }}`. If fewer than three entries exist, render what exists. Below the hero: the Discover-style category `Rail`, then "Suggested discoveries" as a heading row with a "See all" ghost button over the entry grid, then a slim glass strip "Contribute to the directory" with one button, then the Docs strip.

### Discover filter bar

```css
.filterbar { position: sticky; top: 84px; z-index: 30; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 10px; border-radius: var(--r-panel); margin-bottom: 16px; }
.filterbar .searchfield { flex: 1 1 320px; height: 48px; }
.searchfield--flat { background: var(--well); box-shadow: inset 0 0 0 1px var(--divider); -webkit-backdrop-filter: none; backdrop-filter: none; }  /* no glass inside glass */
.entry-grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); }
@media (max-width: 767px) { .filterbar { position: static; } }          /* a sticky bar this tall eats a phone screen */
```

Use `SearchField` with the `searchfield--flat` modifier inside the bar. Do not put `glass` on the field in that case. Keep the sort `Select` and the `Segmented` on the same row from 768 px up; on phones they wrap under the field.

### Resource detail details

- Hero: a 56 px monogram `IconTile` in the entry hue, the serif title, then `MetaLine`: domain in mono, a middle dot, then "Last published" with a formatted date. Category and tag `Chip`s under it.
- Availability: when there are no checks, replace the card with one muted line in the meta area ("Availability not checked yet") plus the `InfoTip`. Show the full card only when checks exist, with the status pill and last checked time.
- Related: `EntryCard`s in a 2-column grid. Each shows why it is related as a small chip ("Shared tag: databases"), not the same sentence on every card.
- On arrival from a deep link (`#resource-vote`), scroll with `scroll-margin-top: 96px`, flash the target, then remove the hash with `history.replaceState`.

### Library and others

Follow the phase 2 `SplitView`, `Disclosure` and `StatCard` specs, with these changes: panels use `.glass`, rows use hairlines, stat tiles use `.glass-tile`, buttons use the one button system, and skeletons are `glass-tile` shapes with the shimmer from phase 2. Anything in phase 2 that says `Card` now means `.glass` for panels and `.glass-tile` for repeated tiles, with at most two levels.

## Performance, accessibility and fallbacks

Glass is expensive when overused, so it comes with a budget, a user switch and checks. Treat the rules below as acceptance criteria, not suggestions.

### Blur budget

| Rule | Limit |
| --- | --- |
| Elements with `backdrop-filter` visible at once | 5 on desktop, 3 on phones. Typical set: header bar, header fade, hero or filter bar, one side panel, one open menu |
| Blur radius | 14 px panels, 22 px floating chrome; 10 and 16 on phones |
| Repeated items (entry cards, tiles, rows, stat tiles) | Never `backdrop-filter`. Use `.glass-tile` |
| Glass inside glass | Never. Inner controls use `.well` or the flat modifier |
| Animating blurred elements | `transform` and `opacity` only. Never animate `blur()`, `width`, `height` or `top` on them |
| `will-change` | Not on glass. Only on the one element actively animating, removed afterwards |
| Full-screen glass (sheets, dialogs) | One at a time, overlay beneath it dims instead of blurring |

Make the blur values variables so phones and the user switch can lower them in one place. Change `.glass` and `.glass-float` to use them:

```css
:root { --blur-panel: 14px; --blur-float: 22px; }
@media (max-width: 767px) { :root { --blur-panel: 10px; --blur-float: 16px; } .header-fade { display: none; } }
.glass { -webkit-backdrop-filter: blur(var(--blur-panel)) saturate(160%); backdrop-filter: blur(var(--blur-panel)) saturate(160%); }
.glass-float { -webkit-backdrop-filter: blur(var(--blur-float)) saturate(170%); backdrop-filter: blur(var(--blur-float)) saturate(170%); }
```

### User switch: reduce glass

Add a toggle in Account, Appearance named "Reduce glass effects". It writes the cookie `nl-glass=off`, which the pre-paint script copies to `html[data-glass="off"]` next to the theme. It turns blur and grain off and uses the solid tokens, and is on automatically when the OS asks for reduced transparency.

```css
html[data-glass="off"] .glass, html[data-glass="off"] .btn { background: var(--solid-panel); -webkit-backdrop-filter: none; backdrop-filter: none; }
html[data-glass="off"] .glass-float { background: var(--solid-float); -webkit-backdrop-filter: none; backdrop-filter: none; }
html[data-glass="off"] .glass-tile { background: var(--solid-panel); }
html[data-glass="off"] body::after, html[data-glass="off"] .header-fade { display: none; }
```

### Non-text contrast

Glass edges are subtle, so form fields need a stronger border than the decorative edge. Computed against the worst-case canvas, these pass the 3:1 rule for component boundaries.

| Token | Dark | Light | Ratio vs panel (worst case) |
| --- | --- | --- | --- |
| `--field-edge` | `rgb(255 255 255 / .38)` | `rgb(16 21 33 / .55)` | 3.21 dark, 4.09 light |
| Focus ring (`--accent`, 2 px, 2 px offset) | `#8FA9F2` | `#2B4FBB` | 7.69 dark, 7.15 light |

Add `--field-edge` to both theme blocks and use it in place of `var(--divider)` in the `box-shadow` of `.input`, `.select`, `.searchfield` and `.searchfield--flat`. Use `outline` for focus rings on glass, not `box-shadow`, so the ring survives `forced-colors` mode.

### Accessibility checks specific to glass

- Text sits only on surfaces listed in the verified contrast table, at 12 px or larger. Muted text is 13 px minimum on tiles.
- Menus, popovers, the palette and sheets get a visible edge and a dimmed overlay; they are never separated from the page by blur alone.
- Every hover effect has a focus equivalent; the whole-card link shows a focus ring around the card.
- `forced-colors` and `prefers-reduced-transparency` render solid surfaces with a real border (rules in the design system section).
- Motion follows the phase 2 rules: nothing moves under `prefers-reduced-motion`, and the hero tilt and card lift are disabled.
- Keyboard: tab order follows visual order; the sticky filter bar and jump rail do not trap focus; skip link goes to `main`.

### Browser support

Chrome, Edge and Safari support the effect with the prefixes shown. Firefox supports `backdrop-filter` from version 103; the `@supports` fallback covers anything older. `mask-composite` has full support in current browsers and the `-webkit-` pair is included for Safari. `color-mix()` and `dvh` need current browsers; if the project targets older ones, ask the owner before adding fallbacks.

## Work plan, tests and definition of done

### Read first

Before any edit, read `package.json` (Tailwind version, installed UI dependencies), `WORK_STATUS.md` and `AGENTS.md`, the global stylesheet and any token file, `layout.tsx`, the header, nav and `nav.ts`, the existing `InfoTip`, `StatCard`, `Card`, `Disclosure` and docs registry, and the Discover, Resource and Rewind page components. Report which phase 2 steps (R10 to R17) are already implemented. This document builds on them; where they are missing, do the matching phase 2 piece first only if a step below needs it, and say so.

### Steps

One reviewable commit group per step. Each ends with `typecheck`, `lint`, unit tests and the Playwright run green, screenshots for the step saved in `docs/ui-shots/` (both themes, 390, 1280 and 1920 px), and `WORK_STATUS.md` updated under a "UI rehaul 3" heading.

| Step | Scope | Gate |
| --- | --- | --- |
| R18 | Foundations: tokens, ambient canvas, glass classes, fallbacks, blur variables, single `.page` container used by header, hero, content and footer, global link reset, remove purple | Contrast CI passes for every pair in the verified tables; header, hero and content left edges equal at 1280 and 1920; no default underlined link left |
| R19 | Controls: `.btn` system, `SearchField`, inputs and selects, `Chip`, `Rail`, `useSlidingIndicator`, `Segmented`; delete every other button style | Search finds no other button classes; component gallery at `/dev/ui` shows all states in both themes |
| R20 | Header and nav: glass pill, nav visible from 1024 px, sliding pill indicator, header fade, mobile sheet, new logo and favicon | Scrolled screenshot shows no text bleeding above or behind the bar; nav links visible at 1280 |
| R21 | `PageHero`, `EntryCard`, monogram, category rail and tiles, Discover | **Review gate 1.** Send screenshots before continuing |
| R22 | Resource detail, action panel, availability and related rework | Mobile bottom bar works; deep link flash works |
| R23 | Home hero, entry grid without wrapper, footer | Hero stack uses real entries only; no purple anywhere |
| R24 | Timeline v2 with jump rail and info panel (Rewind and culture pages), Library, Tools, Contributors | Right side of Rewind is not empty at 1280 and 1920; jump rail follows scroll |
| R25 | Docs, Admin, login and signup, 404 and error pages, "Reduce glass effects" switch, performance pass | **Review gate 2.** Blur budget test, Lighthouse and axe green |

### Tests

- **Unit (Vitest):** `monogram` (AniList to AN, Anime-Planet to AP, Nu HTML Checker to NH, single character and non-Latin titles), `hueFor` is deterministic, `useSlidingIndicator` sets the variables for the active child.
- **Contrast (CI script):** every text pair in the verified tables, both themes, 4.5 minimum; `--field-edge` and the focus ring at 3.0 minimum. Fails the build on regression.
- **Playwright layout:** at 1280 and 1920 the left edge of the header bar, the hero and the first content block differ by at most 1 px on Home, Discover, Resource and Rewind; `scrollWidth <= innerWidth` at 320, 390, 768, 1280 and 1920.
- **Playwright links:** every `a` outside `.prose` and `.link` has `text-decoration-line: none`; Back, Browse the Archive, category and Source links all render in the intended style.
- **Playwright glass budget:** a helper counts elements whose computed `backdrop-filter` is not `none` and that intersect the viewport; it must be 5 or fewer at desktop and 3 or fewer at 390 px on every route, scrolled and unscrolled.
- **Playwright scrolled header:** scroll Discover by 400 px and assert the top 92 px strip is covered by the fade (the element exists and has a `backdrop-filter`).
- **Modes:** run the suite with `reducedMotion: "reduce"`, with `forcedColors: "active"`, and with `html[data-glass="off"]` set (Playwright does not emulate reduced transparency, so test the data attribute); surfaces must be solid and readable in all three.
- **Accessibility:** axe zero serious or critical on every route in both themes; focus ring visible on glass; whole-card links keyboard operable.
- **Performance:** Lighthouse mobile at least 90 on Home and Discover, CLS 0; scroll test on Discover with CPU throttled 4x via the Chrome DevTools Protocol, dropped frames under 5 percent; report the bundle size change (target: under 15 KB gzipped added JavaScript, since most of this phase is CSS).
- **Visual regression:** Playwright snapshots of the gallery and Home, both themes.

### Rules for Codex

- Do the steps in order and stop at the two review gates.
- The sample code is untested illustration. Compile it, fix types, and keep the codebase's own conventions where they differ.
- Do not add dependencies beyond those already approved in phase 2 (`cmdk`, `sonner`, the Newsreader font package). No UI kit and no animation library.
- Every number shown comes from the database. No invented counts, ratings or testimonials.
- Banned: purple, glass on repeated items, glass inside glass, cards inside cards, text under 12 px, default underlined links, native scrollbars on rails, a button style outside `.btn`.
- If something is unclear or a file is missing, stop and ask with the exact file name.
- After each step report what changed, files touched, tests and results, screenshots saved, and anything deferred.

### Definition of done

1. All issues S1 to S11 and B1 to B18 are closed; each bug has a regression test.
2. One container width everywhere; header, hero, content and footer align.
3. The ambient canvas and glass layers are in place in both themes, within the blur budget, with solid fallbacks.
4. One button system, one search field, one chip and one sliding-indicator pattern across the app.
5. Navigation is visible on desktop; the mobile menu is a sheet.
6. No empty right half on any desktop route; no card inside a card.
7. Contrast, axe, Lighthouse, Playwright and unit suites are green.
8. `WORK_STATUS.md` and `AGENTS.md` describe the new tokens, classes and rules.

### Decisions needed before R18

| # | Decision | Recommendation |
| --- | --- | --- |
| G1 | Fixed ambient blue and teal canvas behind the whole app | Yes. Without it glass has nothing to refract. No purple |
| G2 | Glass on chrome and feature panels, faux glass on repeated tiles, solid reading surfaces | Yes. Full glass everywhere hurts legibility and frame rate |
| G3 | Floating pill header with navigation visible from 1024 px | Yes |
| G4 | Serif display titles (Newsreader) on every page, including Home | Yes. Fixes the mixed title styles |
| G5 | Keep the single blue accent and remove the purple glow | Yes |
| G6 | Add "Reduce glass effects" to Account, Appearance | Yes |
| G7 | Category icon and hue source: static map in code first, database columns later | Static map |
| G8 | Adopt the new NetLore mark, wordmark and favicon (files sent separately) | Yes. Put `favicon.svg` in `app/icon.svg` and use the mark in the header |
| G9 | Home hero art: the glass entry stack instead of the orbit illustration | Yes |

### 5. Chips, rails and category tiles

Rails replace the native scrollbar and the wall of links. Chips are pills; the active chip takes an accent tint. Category tiles have one fixed height, one line of name with ellipsis, and a meaningful icon.

```css
.rail { display: flex; gap: 8px; overflow-x: auto; padding: 4px 20px; scroll-snap-type: x proximity; scrollbar-width: none;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 20px, #000 calc(100% - 20px), transparent);
          mask-image: linear-gradient(90deg, transparent, #000 20px, #000 calc(100% - 20px), transparent); }
.rail::-webkit-scrollbar { display: none; }
.rail > * { flex: none; scroll-snap-align: start; }

.chip { display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; border: 0; border-radius: var(--r-pill); color: var(--fg); white-space: nowrap; cursor: pointer;
  font: 600 14px/1 var(--font-sans); background: var(--tile-tint); box-shadow: inset 0 0 0 1px var(--divider), inset 0 1px 0 var(--hi);
  transition: transform var(--dur-1) var(--ease-out), background-color var(--dur-1), box-shadow var(--dur-1), color var(--dur-1); }
.chip:hover { transform: translateY(-1px); }
.chip small { color: var(--muted); font: 500 12px var(--font-sans); }
.chip[aria-pressed="true"], .chip[aria-current="true"] { color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, var(--tile-tint)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }

.cat { display: flex; align-items: center; gap: 12px; flex: none; width: 216px; height: 68px; padding: 0 16px 0 12px; color: var(--fg); }
.cat__text { min-width: 0; display: grid; }
.cat__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.cat__count { color: var(--muted); font-size: 13px; }
.cat[aria-current="true"] { box-shadow: var(--shadow-1), inset 0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent); }
```

Category tile markup: a `Link` with `className="cat glass-tile"`, an `IconTile` (40 px) in the category hue, then the name and count. If the categories table has no icon or hue, add a static map in `src/lib/category-meta.ts` keyed by slug (Databases `database`, Web development `code`, Anime & Manga `sparkle`, Art & Animation `palette`, Communities `users`, Blogs `pen`, Design & Creative Tools `shapes`) with a hash-based hue fallback. No two neighbouring tiles may share an icon unless they share a meaning.

### 6. Entry card

One glass tile, one stretched link, a quiet footer. The monogram comes from the title, not the domain, and the hue is deterministic per entry so cards differ without any data.

```ts
// src/lib/monogram.ts
const HUES = ["blue", "teal", "violet", "amber", "green", "rose", "slate"] as const;
export function monogram(title: string) {
  const w = title.replace(/[^\p{L}\p{N}\s-]/gu, "").trim().split(/[\s-]+/).filter(Boolean);
  const s = w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? "?").slice(0, 2);
  return s.toUpperCase();                      // AniList -> AN, Anime-Planet -> AP, Nu HTML Checker -> NH
}
export function hueFor(slug: string) {
  let h = 0; for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}
```

```tsx
// src/ui/entry-card.tsx
export function EntryCard({ e, saved, votes }: { e: Entry; saved?: boolean; votes: number }) {
  return (
    <article className="entry glass-tile" data-hue={hueFor(e.slug)}>
      <Link href={`/resources/${e.slug}`} className="entry__main">
        <span className="entry__mono" aria-hidden>{monogram(e.title)}</span>
        <b className="entry__title">{e.title}</b>
        <span className="entry__domain">{e.domain}</span>
        <p className="entry__desc">{e.description}</p>
      </Link>
      <div className="entry__tags">
        {e.status && e.status !== "unknown" && <StatusPill status={e.status} />}
        {e.category && <span className="chip chip--static">{e.category}</span>}
      </div>
      <div className="entry__actions">
        <a className="btn btn-ghost btn-sm" href={e.url} target="_blank" rel="noopener noreferrer">Visit <Icon name="external" size={14} /></a>
        <SaveButton id={e.id} saved={saved} className="btn btn-ghost btn-sm" />
        <VoteButton id={e.id} count={votes} className="btn btn-ghost btn-sm" />   {/* shows the number only when above 0 */}
      </div>
    </article>
  );
}
```

```css
.entry { display: grid; gap: 12px; padding: 16px; align-content: start; }
.entry__main { display: grid; grid-template-columns: auto 1fr; column-gap: 12px; row-gap: 2px; color: inherit; }
.entry__main::after { content: ""; position: absolute; inset: 0; border-radius: inherit; }          /* whole card is the link */
.entry__mono { grid-row: span 2; display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--r-field); background: var(--h-bg); color: var(--h-fg); font: 600 14px var(--font-mono); }
.entry__title { font-size: 16px; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.entry__domain { font: 13px var(--font-mono); color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry__desc { grid-column: 1 / -1; margin-top: 8px; color: var(--fg); font-size: 14.5px; line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.entry__tags { display: flex; flex-wrap: wrap; gap: 6px; min-height: 0; }
.entry__actions { position: relative; z-index: 1; display: flex; gap: 2px; margin: auto -6px -6px; padding-top: 10px; border-top: 1px solid var(--divider); }
.chip--static { height: 28px; padding: 0 10px; font-size: 13px; cursor: default; }
.chip--static:hover { transform: none; }
```

Compact view (the Grid and Compact toggle): the same data as a single-line row without the description, 56 px tall, on a shared panel with hairline dividers, not one tile per row.

### 7. Resource action panel

One primary, one glass button, a row of three equal icon actions, one quiet report link. Nothing else. On mobile it becomes a fixed bottom bar.

```tsx
// src/app/resources/[slug]/actions.tsx
<aside className="actions glass" aria-label="Actions">
  <a className="btn btn-primary btn-block" href={url} target="_blank" rel="noopener noreferrer">Visit website <Icon name="external" size={16} /></a>
  <SaveToLibraryButton className="btn btn-block" />
  <div className="actions__row">
    <ShareButton className="btn" /><VoteButton count={votes} className="btn" /><WatchButton className="btn" />   {/* each: icon above a 12.5 px label */}
  </div>
  <hr className="divider" />
  <Link className="btn btn-ghost btn-sm btn-block" href={reportHref}><Icon name="flag" size={16} /> Report or suggest an edit</Link>
</aside>
```

```css
.actions { position: sticky; top: 96px; display: grid; gap: 10px; padding: 16px; }
.actions__row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.actions__row .btn { flex-direction: column; gap: 6px; height: 64px; padding: 0; border-radius: var(--r-tile); font-size: 12.5px; }
.actions .divider { margin: 4px 0; }
@media (max-width: 1023px) {
  .actions { position: fixed; z-index: 45; inset: auto 12px calc(12px + env(safe-area-inset-bottom)) 12px; grid-template-columns: 1fr auto; padding: 10px; border-radius: var(--r-pill); }
  .actions .divider, .actions > .btn-ghost, .actions > .btn-block:nth-of-type(2), .actions__row { display: none; }   /* keep Visit and a Save icon on phones; the rest live in a More menu */
}
```

On phones keep "Visit website" and a Save icon button in the bar, and move Share, Vote, Watch and Report into a `More` popover so the bar stays one row. Add bottom padding to the page equal to the bar height.

### 8. Page hero

A glass panel with a back chip, eyebrow, serif title, one-line lede and actions. The right side carries something real: stat tiles, the search field, or entry meta. No empty right half. Name the class `.pagehero` so it does not collide with the phase 2 Home `.hero`.

```tsx
// src/ui/page-hero.tsx
export function PageHero({ eyebrow, title, lede, back, info, actions, aside, hue = "blue" }: PageHeroProps) {
  return (
    <section className="pagehero glass" data-hue={hue}>
      {back && <Link href={back.href} className="btn btn-ghost btn-sm pagehero__back"><Icon name="arrow-left" size={16} />{back.label}</Link>}
      <div className="pagehero__grid">
        <div className="pagehero__copy">
          {eyebrow && <p className="t-eyebrow">{eyebrow}</p>}
          <h1 className="t-display">{title}{info && <InfoTip topic={info} />}</h1>
          {lede && <p className="pagehero__lede">{lede}</p>}
          {actions && <div className="pagehero__actions">{actions}</div>}
        </div>
        {aside && <div className="pagehero__aside">{aside}</div>}
      </div>
    </section>
  );
}
```

```css
.pagehero { overflow: hidden; padding: clamp(20px, 4vw, 40px); margin-bottom: 24px; }
.pagehero::after { content: ""; position: absolute; z-index: -1; right: -12%; bottom: -55%; width: 60%; aspect-ratio: 1; pointer-events: none;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--h-fg, var(--accent)) 22%, transparent), transparent); }
.pagehero__back { margin: -8px 0 12px -8px; }
.pagehero__grid { display: grid; gap: 28px; }
@media (min-width: 1024px) { .pagehero__grid { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); align-items: end; } }
.pagehero__lede { max-width: 56ch; margin-top: 10px; color: var(--muted); font-size: 17px; line-height: 1.55; }
.pagehero__actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
.pagehero__aside { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; }
```

The `t-display` serif style applies to every page title, including Home, Discover and Resource, fixing the mixed title styles. Mobile: title at `clamp(30px, 8vw, 44px)`, the aside drops below, and decorative glow is hidden.

### 9. Timeline v2 (Internet Rewind and the Admin audit log)

No boxed rows and no collapsible group boxes. A sticky year label on the left, a gradient line with glowing nodes, and entries as plain content that gets a quiet tint on hover. A glass jump rail of year chips sits sticky under the sub-tabs and replaces the wall of links and the Year filter button.

```tsx
// src/ui/timeline.tsx
export function Timeline({ groups }: { groups: { id: string; year: string; precision?: string; items: TimelineItem[] }[] }) {
  return (
    <ol className="tl">
      {groups.map((g) => (
        <li key={g.id} id={g.id} className="tl__group">
          <div className="tl__label"><span className="num">{g.year}</span>{g.precision && <small>{g.precision}</small>}</div>
          <ul className="tl__items">
            {g.items.map((it) => (
              <li key={it.id} className="tl__item">
                <span className="tl__node" aria-hidden />
                <h3>{it.title}</h3>
                {it.summary && <p>{it.summary}</p>}
                <div className="tl__meta">{it.sources.map((s, i) => <a key={s.url} className="link" href={s.url} target="_blank" rel="noopener noreferrer">Source {i + 1}</a>)}</div>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
```

```css
.tl { list-style: none; margin: 0; padding: 0; display: grid; gap: 40px; }
.tl__group { display: grid; gap: 12px; }
@media (min-width: 768px) { .tl__group { grid-template-columns: 140px 1fr; gap: 24px; } }
.tl__label { align-self: start; display: flex; align-items: baseline; gap: 8px; }
@media (min-width: 768px) { .tl__label { position: sticky; top: 112px; flex-direction: column; gap: 2px; } }
.tl__label .num { font: 600 28px var(--font-serif); } .tl__label small { color: var(--muted); font-size: 13px; }
.tl__items { position: relative; list-style: none; margin: 0; padding: 0 0 0 32px; display: grid; gap: 8px; }
.tl__items::before { content: ""; position: absolute; left: 6px; top: 12px; bottom: 12px; width: 2px; border-radius: 2px; background: linear-gradient(var(--accent), transparent); opacity: .5; }
.tl__item { position: relative; padding: 10px 14px; margin-left: -14px; border-radius: var(--r-tile); transition: background-color var(--dur-2); }
.tl__item:hover { background: var(--well); }
.tl__node { position: absolute; left: -2px; top: 17px; width: 14px; height: 14px; border-radius: 50%; background: var(--bg); box-shadow: 0 0 0 2px var(--accent), 0 0 0 6px color-mix(in srgb, var(--accent) 18%, transparent); }
.tl__item h3 { font: 600 17px/1.35 var(--font-sans); } .tl__item p { margin-top: 4px; color: var(--muted); font-size: 15px; line-height: 1.55; }
.tl__meta { display: flex; gap: 12px; margin-top: 6px; font-size: 13px; }
.jump { position: sticky; top: 84px; z-index: 30; margin: 0 0 24px; padding: 6px 0; border-radius: var(--r-pill); }
```

The jump rail is a `Rail` of `Chip`s (`2022`, `Dec 2020`, `2017`, ...) with `aria-current` driven by `useScrollSpy`, and clicking one scrolls to the group id. Only offer a decade `Select` filter if the data grows past about 60 groups, and make it apply on change. Drop "year only" from every chip; show it once as small text in the year label. The Admin audit log uses the same component with event icons in the node.
