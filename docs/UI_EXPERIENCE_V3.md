# NetLore visual experience V3

This is the design baseline for Phase 4.5 and later. [Liquid UI 3.0](UI_LIQUID_3.md) describes the current production surfaces, responsive rules and component integrations. [Phase 2.6](UI_REHAUL_V2.md) remains the implementation baseline through 4F. The [implementation plan](../IMPLEMENTATION_PLAN.md) governs scope, security, privacy, and checkpoint authorization.

## Visual identity

Build a recognizable editorial platform with compact navigation, clear typography, module-specific artwork, and useful interactive surfaces. Preserve the NetLore monogram, separate staff shell, and the existing light, dark, and system preference. Use the existing theme architecture.

| Starting token | Obsidian | Light |
| --- | --- | --- |
| Canvas | `#08090D` | `#F5F5FA` |
| Surface | `#10121A` | `#FFFFFF` |
| Elevated surface | `#181B26` | `#ECEEF7` |
| Decorative border | `#272B3B` | `#DDE0EC` |
| Primary text | `#EEF0F8` | `#181A29` |
| Muted text | `#959BB0` | `#62677B` |
| Brand accent | `#8B9CFF` | `#5145CE` |
| Secondary accent | `#A78BFA` | `#7456D8` |

Adjust tokens for contrast and hierarchy. Keep operational colors semantic and pair each status color with a label or shape. Reserve gradients, neon accents, spotlights, animated borders, translucency, and layered surfaces for a clear visual purpose. Local SVG or CSS artwork can establish module identity. Mark decorative previews as decorative and render record counts, status, and activity from real data.

Evaluate Space Grotesk for branding and display type, Geist Sans for controls and navigation, Geist Mono for technical values, and Newsreader for editorial reading. Audit IBM Plex and Newsreader first. Self-host licensed font subsets with notices, scope loading to the routes that use each family, and include appropriate script fallbacks. Use sentence case for ordinary labels and reserve bold type for hierarchy.

## Links, controls, and motion

- Style linked card titles with a neutral foreground and visible hover and focus. Use clear current states for navigation and button-like links for actions. Preserve distinguishable inline prose links and citations. Indicate external destinations where helpful.
- Keep native anchor and button semantics. Use a single stretched link or separate action areas in a card. Preserve keyboard focus, dismissal, and accessible names. Reuse the existing accessible primitives where they serve the interaction.
- Use CSS or a single compatible animation library. Motion can support card feedback, navigation, menus, accordions, saving, copying, and resizing. Respect reduced-motion preferences, pause offscreen work, and omit unnecessary pointer effects on touch devices.
- Limit spotlight and other pointer listeners to selected surfaces. Lazy-load expensive visual components, keep long lists efficient, and let navigation and mutations proceed immediately.

## Third-party components

In 4.5A, review actual catalogs and pinned source implementations. Evaluate free candidates from [React Bits catalog](https://reactbits.dev/c/components), [React Bits source](https://github.com/DavidHDev/react-bits), [shadcn/ui](https://ui.shadcn.com/), [Aceternity UI](https://ui.aceternity.com/), [Magic UI](https://magicui.design/), [Motion](https://motion.dev/), [React Flow](https://reactflow.dev/), and [Recharts](https://recharts.org/).

- Start with React Bits Magic Bento, Spotlight Card, Folder, Animated List, Stepper, Profile Card, Card Nav, Click Spark, and Counter. Consider Card Swap, Masonry, Stack, Dock, Staggered Menu, Chroma Grid, Border Glow, Animated Content, or Elastic Slider where the interaction calls for one.
- Use compatible Radix or shadcn patterns for command palettes, navigation, sidebars, panels, dialogs, sheets, menus, tabs, carousels, tooltips, popovers, skeletons, empty states, pagination, tables, and charts. Preserve working accessible primitives unless the replacement offers a specific benefit.
- Check availability, cost, dependencies, license terms, and distribution rights against the exact source revision before adoption. Review the Commons Clause when it applies to React Bits. Retain required notices and record why a free alternative was selected when a candidate is unsuitable.
- Prefer small, reviewed source integrations and reusable wrappers connected to real NetLore data and actions. Pin compatible dependencies with the npm lockfile. Review installer source and proposed file changes before execution, then inspect the resulting diffs. Keep paid kits and unused ecosystems out of the package set.
- Create `docs/THIRD_PARTY_COMPONENTS.md` when integration begins. For each component record its source URL, version or commit, license, dependencies, integration files, local changes, and routes.
- Phase 4.5 requires at least five distinct creative third-party component types in working page compositions, subject to documented license, compatibility, or accessibility blockers and verified free alternatives.

See the [component registry](THIRD_PARTY_COMPONENTS.md) for the shipped source integrations and notices.

## Page compositions

| Checkpoint | Design work |
| --- | --- |
| 4.5A Visual foundation | Obsidian and light themes, typography, reusable wrappers, accessible interactions, site-wide link styling, and one motion approach. |
| 4.5B Home, navigation, and Discover | Compact headline, local network artwork, immediately available search, discovery and library actions, asymmetric bento, real featured resources and archive highlights, categories, tools, and contributor entry points. Use selected spotlight surfaces, local identities, compact and comfortable list modes, save and visit controls, actual health and history, a desktop resource action rail, and mobile filters and bottom navigation. |
| 4.5C Library and Tools | Real collection folders and bookmark stacks, list/grid preferences, context menus, details drawer, resizable workspace where useful, bulk feedback, and import and submission steppers. Use a typed tool registry for route, icon, artwork, accent, execution type, and availability. Keep tool results and comparisons grounded in their existing algorithms and privacy boundaries. |
| 4.5C.1 Library hierarchy and decluttering | Show immediate folders alongside direct bookmarks, retain folder URLs, and use an expandable tree, breadcrumbs, and contextual actions. Support explicit inside, before, after, and root drop targets with a destination picker. |
| 4.5D Profiles, Account, Docs, and Admin | Local banners and meaningful avatars, public identity, biography, eligible contributions, and real revision activity. Group functional account destinations and use a preview where appropriate. Retain handbook anchors, contextual help, expandable guides, workflow diagrams, and scroll-aware navigation. Staff keeps its separate operational workspace with measured counts, timelines, and review queues. |
| 4.5E Archive, mobile, and hardening | Visual timelines, expandable events, year/month navigation at known precision, evidence cards, ratio bars, vote feedback, editorial context, and Graveyard status. Review responsive layout, consistency, keyboard use, contrast, reduced motion, and regressions across the application. |

Use compact mobile compositions with safe-area padding, readable long labels, and accessible touch targets. Keep searches and primary actions within reach. Public profile URLs require a separate compatibility decision. Only show contribution heatmaps when underlying public activity supports them. Private Library illustrations use local artwork or explicitly saved data.

In Archive, keep month- and year-only labels at their recorded precision. Preserve the destination of each removed-source citation. Rewind, Graveyard, charts, and public search read current published projections. Label rankings by their actual editorial or NetLore vote scope.

Use a compact editorial masthead and a local icon treatment for each collection of archive pages. Keep entry types and periods navigable with links and use native disclosures for evidence and timeline groups. A Rewind month jump links to a period on the displayed page. Keep year-only records in their own groups. Ratio bars scale only when both approved counts are present and the larger count is positive. Keep recorded counts and NetLore votes distinct. Graveyard status comes from published source observations. Public archive bylines and revision history require their own approved data projection.

## Personal workspace controls

Fandoms use local revisioned artwork with scoped accents, URL-backed navigation, and reading-order masonry. Keep feed actions in disclosures and use generic spoiler controls until the reader asks to reveal a still-public linked record.

Use Appearance Studio for revisioned artwork selection and in-place light and dark previews. Use the published-record picker for eligible editorial references. Keep community color scoped to identity surfaces and use global tokens for semantic states.

Mutuals uses the Library navigation group, a compact private workspace header, and existing cards and disclosures. Show initials from saved contact names, use manual profile references, and keep contact and bookmark queries in authenticated actions.

The Fluid UI layer gives navigation and Orbit controls translucent surfaces with solid fallbacks. Desktop Card Nav forms one header with a centered wordmark and four expandable destination groups. Mobile uses the labeled Home, Discover, Save, Library, and More bar with a grouped Radix sheet. The bar sits inside safe-area edges and yields to dialogs and the keyboard. Use pointer-sensitive Border Glow on selected linked surfaces and retain static focus cues. The original animated Folder opens real papers in place on desktop fine-pointer layouts. Its closed geometry sets the shelf height. Focus a paper to see its Open action, or drag it onto a valid Library destination to move it. Extracting it onto empty space affects its visual position. Folder names and compact touch cards open the collection. Preserve visible focus and honor reduced motion.

Starter packs use the shared fandom artwork and spotlight cards. Glass filters collapse into the page flow on mobile. Pack details keep editorial order and show recommended accounts from the published Creator Directory.

Keep one primary action in each workspace. Give the header a title, breadcrumbs where there is hierarchy, and a concise count. Put rename, move, delete, and secondary tasks in context menus or the workspace overflow. Reveal bulk controls only during selection. Keep the same destinations available through a collection sheet on narrow layouts and put detailed instructions in contextual help. Apply this approach to future Mutuals and My Orbit workspaces.

Use distinct drop zones for nesting, ordering, and root placement. Preserve a keyboard and touch alternative with a searchable destination picker. Report changes after the server confirms them. Bookmark drops from Inbox add a membership. Drops from a folder remove only that source membership, and the picker can also add a membership.

Separate removal of a folder membership from permanent bookmark deletion. Show removal only inside a collection and keep the bookmark in Inbox after its final membership is removed. Confirm permanent deletion and show how many collections it affects. Use surface, border, and press feedback for controls and linked cards. Retain focus rings, active navigation indicators, and underlines for prose links and citations.

Keep profile, account, handbook, and staff headers compact. Show the primary action near the content and reveal secondary actions in menus or disclosures. Group account settings behind one navigation control on narrow layouts. Prefer compact metric strips and dated activity over oversized cards. Label real zeros, missing data, stale checks, and unconfigured services accurately. Keep generated profile references out of public identity labels and use the existing public credit data for contribution visuals. Apply these rules to Fandoms, Mutuals, and My Orbit.

## Boundaries and acceptance

Keep existing routes, data, publication and withdrawal rules, moderation, tool execution, worker behavior, and authorization. Use bounded presentation queries and owner-scoped view models where real data requires them. Changes to domain contracts, auth, or schema require an authorized feature checkpoint. Private bookmarks and Mutuals use local identity fallbacks. Preserve the isolated-fetch gate and existing X, privacy, and external provider restrictions.

For each authorized implementation checkpoint, run relevant lint, TypeScript, unit, integration, authorization and privacy checks, theme contrast checks, dependency compatibility checks, and one production build. Keep reports limited to actual results.

Owner acceptance covers both themes, purposeful motion, keyboard and reduced-motion behavior, desktop width, mobile density, visible module identities, and working components on their real routes. Check Home, Discover, Library, Tools, profiles, Account, Docs, Staff, and Archive workflows. The owner performs browser and visual review. Record unperformed checks as **PENDING OWNER QA**.
