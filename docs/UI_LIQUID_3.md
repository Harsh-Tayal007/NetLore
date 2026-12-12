# Liquid UI 3.0

[Phase 3 Glass](UI_REHAUL_3.md) supersedes the pre-rehaul visual rules for its completed checkpoints. This document keeps the prior audit and measurements.

Liquid UI 3.0 extends the [V3 experience](UI_EXPERIENCE_V3.md) and its Obsidian Dark and Porcelain Light themes. The shared layer lives in [liquid.css](../src/styles/liquid.css). Theme colors, focus indicators, overlay layers and timings come from [tokens.css](../src/styles/tokens.css).

## Surfaces and motion

| Surface | Use |
| --- | --- |
| Standard, subtle and raised | Existing Card contracts for reading, status and workspace controls |
| Interactive | Opaque raised Card with a focus or hover edge for Resource, Fandom, Creator and Mutual listings |
| Editorial | Opaque warm-tinted Card and a leading accent for Archive entries and Starter Packs |
| Floating navigation | Card Nav, compact header and labeled mobile Dock with a translucent wash when supported and solid theme fallback |
| Overlays | Radix dialogs and sheets with bounded scrolling, safe-area insets and visible close controls |

Use optical highlights and strokes on opaque repeated surfaces. Backdrop filtering serves the shell. Existing springs, panel transitions and animated height stay in the vendored components. CSS edge transitions honor reduced motion. Selected mobile destinations and surface borders remain visible in forced colors. [Component sources and notices](THIRD_PARTY_COMPONENTS.md)

## Responsive composition

- The centered Card Nav remains at 960 px and above. Below it, the labeled five-action Dock and More sheet retain their existing routes and focus behavior. More links stack below 368 px. The global search dialog fills the screen below 640 px.
- Home has a bounded editorial hero and keeps its desktop network artwork. Discover keeps Grid and Compact views. Public search puts record type up front and places advanced filters in a native disclosure that opens for active advanced filters.
- Fandom and Creator cards keep local identity artwork. Creator identifiers can wrap beside their icon. Archive keeps its evidence, timeline and ranking layouts. Only Archive listing and Starter Pack surfaces use the warm editorial treatment.
- Library retains its existing Folder, owner-scoped commands and touch alternatives. Mutuals use compact contact cards. Both graph views retain their list interfaces and lazy graph canvases.
- Content Studio uses the available content width. Below a 448 px Studio container, review rows stack their inspection action and the primary publication action takes a full row. Import and publication continue to use their own scrollable Stepper dialogs.

## Confirmed audit findings

| ID | Module | Severity | Condition and correction | Evidence |
| --- | --- | --- | --- | --- |
| NL-01 | Disposable PostgreSQL | Medium | Finishing a test run retained the full cluster. The runner now removes it after confirmed shutdown and keeps failure logs. | [Runner](../scripts/test-postgres-local.ps1#L27), [storage record](local-storage.md), disposable runs and cache safety test |
| NL-02 | Archive | Low | A search with zero published hits showed the same text as an empty category or page and failed the visibility regression. The empty state now identifies the search. | [Archive page](<../src/app/(public)/archive/page.tsx#L46>), `directory.db.test.ts` |
| NL-03 | Public graph | Low | Searching from the graph waited for the graph query before starting independent catalog search. Both requests now start together with their own error states. | [Public graph](<../src/app/(public)/graph/page.tsx#L15>), `public-graph.test.ts` |
| NL-04 | Search | Low | Opening search on a phone used desktop-oriented positioning. The global search dialog now fills the phone screen, and the search page places advanced filters behind a disclosure. | [Global search sizing](../src/styles/liquid.css#L113), [search page](<../src/app/(public)/search/page.tsx#L53>), [owner QA matrix](release-qa.md) |

The targeted audit covered live-session authorization, publication and import eligibility, owner-scoped Library and Mutuals, public discovery and graph, extension tokens, PWA cache scope, sharing and client-side utility handling. No critical or high-severity defect was confirmed in the reviewed paths. These checks are scoped to the recorded tests and source paths. Content Studio still hydrates eligibility for all matching manifest drafts to support cross-page selection, so large batches need staging measurement. Rendering, touch behavior, assistive technology and real-device performance remain owner QA.

## Build measurements

The isolated Node 22.24.0 Webpack build passed. Comparing the existing production output and the new build, the 155 emitted JavaScript chunks increased from 2,610,517 to 2,610,727 raw bytes. The two CSS files increased from 207,415 to 213,853 raw bytes. These are build artifacts. Device rendering cost and load latency still need measurement.
