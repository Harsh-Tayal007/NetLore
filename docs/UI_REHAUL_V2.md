# NetLore visual identity and interaction

This records Phase 2.6 and the existing presentation baseline through 4F. [UI Experience V3](UI_EXPERIENCE_V3.md) governs Phase 4.5 and later. Existing security, privacy, architectural, accessibility, and verification requirements remain in force.

## Foundation

- NetLore is an editorial reference library with different layouts for discovery, documentation, personal workspaces, tools, community profiles, and staff operations.
- Use the canvas, surface, elevated surface, and sidebar tokens to express hierarchy. Blue identifies actions and selection. Semantic status colors always have an accompanying label and shape. Use cards for related content or real metrics and keep ordinary reading surfaces simple.
- IBM Plex Sans remains the interface font and IBM Plex Mono remains the data font. Use Newsreader for editorial titles and documentation headings. The application serves the Latin WOFF2 locally and requests it only where CSS uses the face.
- Shared controls use an 8 px radius, cards 12 px, and dialogs 14 px. Use existing Radix focus and dismissal behavior for menus, dialogs, and drawers. Motion uses short opacity, translation, and color transitions with a reduced-motion override.
- The public desktop shell uses a single horizontal header. The compact navigation stays available below 896 px. Library, Docs, Tools, and community pages have their own width rules. Staff is full width with separate navigation.
- StatCards accept only available values. Show measured zero as zero and unavailable values explicitly. Retain the route authorization, roles, bounded queue results, and existing data sources.

## Asset provenance

The original NetLore mark combines an N and an L in one line with a terminal dot. The shared header and browser icon use the same asset at `src/app/icon.svg`.

Newsreader Latin is the normal weight-axis WOFF2 from `@fontsource-variable/newsreader@5.3.0`, distributed under SIL OFL 1.1. The font and corresponding license are in `public/fonts`. No runtime font service or package dependency is required.

## Batches

1. V2-A establishes tokens, typography, controls, cards, motion, and the shared shell.
2. V2-B updates documentation and contextual help, including section anchors, scrollspy, guides, and diagrams derived from existing workflows.
3. V2-C redesigns the staff workspace and uses only existing authorized operational data.
4. V2-D redesigns the public and signed-in feature pages with their current functionality.
5. V2-E consolidates the presentation and verifies consistency and accessibility. Owner performs browser and visual review.

## Phase 3 UI integration requirements

- Show actual resource availability, checked time, and supporting evidence through the shared status marks and timelines. Keep availability Unknown until a recorded check exists. Show stale or failed checks explicitly when the existing service data supports that distinction.
- Use the staff layout, StatCards, and existing accessible controls for authorized service health, job queues, and audited retry actions. Show measured zero, unavailable data, and unconfigured services as distinct states.
- Keep public directory and private Library searches separate. Network-dependent controls require the isolated fetch service and SSRF gate in the implementation plan. Keep private URLs, request details, and credentials out of public results and operational UI.
