# NetLore 1.0.0-rc.1

**Current deployment update (18 December 2026):** The owner explicitly confirmed public access; [NetLore production website](https://netlore-private-web.vercel.app/) is now public on Vercel Hobby with Standard Protection. Separate job deployment remains fully protected. Saved setting verified, live homepage loaded, and anonymous Library redirected to NetLore login. Neon read-only checks confirm 50 migration rows, restricted worker permissions, forced bookmark RLS, a successful scheduled run today and 228 published records. Full release QA, environment verification, legal and recovery gates remain open. See the [current checklist and handoff](PROJECT_HANDOFF.md) for authoritative inventory, remaining launch gates and restart instructions.

The details below record the earlier December 13 candidate assessment for historical context; older pending catalog dependencies and staging migration counts are superseded by the current handoff. [Owner QA matrix](release-qa.md) · [Release gates](release-gate.md)

## Candidate scope

- Discover, contributor submissions, staff review and moderation, Fandoms, Creators and Starter Packs.
- Archive, documented trends and ratios, Hall of Fame, Rewind, Graveyard and Lost & Found.
- Private Library with nested collections and the desktop Folder, Mutuals, Identity Memory, reminders, private search and My Orbit.
- Published graph and search, opt-in recommendations, PNG and revocable collection sharing, Chromium extension, PWA and browser-local Tools Hub.
- Node 22.24.0 production baseline, npm 11.6.1, PostgreSQL 16 or newer, reference staging PostgreSQL 17.12, and migrations through `048_catalog_category_transfer.sql`. Production requires the HTTPS origin, dedicated database roles, generated auth secret and approved operator configuration described in the deployment guide.

Production registration stays closed. Public email delivery and recovery require a production delivery path and a real inbox test. Offline use offers a generic fallback. Network monitoring and inspection remain deferred pending the Linux isolation gate. The standalone Markdown editor and annual recap ideas remain deferred.

## Release decision

| Gate | Result |
| --- | --- |
| Repository preparation | Private GitHub repository connected. Verify the selected commit in Actions → NetLore checks → verify. Licensing, release tagging and distribution remain owner gates. |
| Local technical verification | **PASS.** See the verification record below and the 7A–7F results in [WORK_STATUS.md](../WORK_STATUS.md). |
| Owner acceptance | **PENDING.** Prior approvals for 4E, 4F and Phase 4.5 and the recorded desktop header, More sheet and Folder behavior remain in evidence. Other manual review stays open. |
| Staging rehearsal | **PENDING.** Prior isolated PostgreSQL/Webpack HTTP and native restore rehearsal passed. Docker is unavailable on this machine. Compose execution, target credentials and editorial policy rehearsal still need the approved host and source revision. |
| Production preflight | The working database now has 48 matching migration checksums and the worker login can record lifecycle state. Target HTTPS/authentication, operator contact, backup storage, live worker and extension if enabled still need staging verification. |
| Operations and legal | **PENDING.** Confirm TLS and proxy integrity, target capacity, external alerts, encrypted off-host restore and retention, legal approval and contact ownership. Test real email delivery before opening registration. |
| Public launch authorization | **PENDING.** The owner must explicitly approve the release after reviewing these gates. |

## Public content

Read-only counts from the working local database on December 13, 2026. Migration 048 is recorded and Trusted publishing is active.

| Resources | Fandoms | Creators | Starter Packs | Archive entries | Lost & Found |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 113 | 20 | 0 | 0 | 30 | 0 |

The working catalog has one Creator draft and no pending Resource proposals, Starter Pack drafts or proposed Fandom links. Read-only manifest comparison found 20 missing Fandom links with public endpoints and one blocked link, 11 missing alternatives with public endpoints and one blocked alternative, 50 Creator candidates whose referenced records are published (including the existing draft), and 12 packs whose listed items are published. The other three packs still need the Gintama, One Piece and Debian Creator records. MyAnimeList is now published. MDN still needs an editorial revision for the DevDocs alternative. The live plan in **Content Studio → Dependencies** applies the current validation and policy to these candidates. Use its authenticated workflow for draft imports and review. [Initial editorial guide](content/initial/README.md)

The current manifest has a Foundation import receipt and no Dependency receipt. The earlier Dependency receipt predates the current manifest. Start with **Process all eligible dependencies**, then review the resulting drafts and links before repeating for the three unlocked packs. [Current owner sequence](content/initial/README.md#complete-the-current-local-intake)

An earlier loopback rehearsal found all 162 records then published in the search catalog and sitemap. Sample records appeared in public lists and sharing metadata and returned PNG share cards. The signed-out home returned recommendations and the public Gintama graph included approved links. The Creator draft was excluded from sitemap and returned 404 for direct public access and sharing. Live Creator and Starter Pack publication still awaits editorial review.

## Verification and capacity

The December 13 release pass covers the existing navigation and application shell, authorization and data boundaries, worker lifecycle and a draft-only catalog transfer. Source inspection identified missing worker singleton enforcement, no persisted graceful stop, and an unlinked Fandom search error for screen readers. The check harness also mixed Node and Vitest test discovery and expected old static search field IDs. The fixes retain the Glass styles and existing publishing policy. Browser, installed extension and target-environment QA remain open. [Owner walkthrough](release-qa.md) · [Catalog transfer](editorial-catalog-transfer.md) · [Private staging options](staging-options.md)

Final lint, strict TypeScript, 228 Vitest tests and one Node cache guard test passed. Eight disposable PostgreSQL suites passed 54 checks in total, including clean schema upgrades, worker lifecycle and backup/restore with erasure replay. The native build passed one isolated Webpack build under Node 22.24.0. The locked dependency check reported zero npm advisories. Compose execution on the approved host remains open.

| Scope | Current disposition |
| --- | --- |
| Phases 0–2 | Identity, private Library and public editorial workflows are present. Hosted email and recovery, legal sign-off and the production authorization checks are open. |
| Phase 3 | The local worker login and queue grants work. Two processes were reporting at acceptance, including a worker started before the upgrade. One database session held the worker lock. Stop the pre-upgrade worker from its original terminal. Outbound fetch, public network checks and external uptime monitoring retain their separate configuration and verification gates. |
| Phases 4–5 and Content Studio | Archive, Fandoms, Creators, Packs, Mutuals and publication tooling are present. The remaining editorial dependencies are listed above. Owner interaction QA remains open. |
| Phase 6 | Publishing and revocation for explicit collection snapshots use schema 046. Owner walkthroughs for sharing, Chromium permissions and production origin, PWA installation/offline/privacy, and the public graph remain open. Markdown editing and optional annual recap ideas remain deferred. |
| Phase 7 | Staging, target infrastructure, tested recovery and alerts, legal approval, owner QA and release authorization remain launch blockers. |
| Q1–Q10 and R18–R25 | Source and focused checks cover the recorded Liquid and Glass changes. Final polish corrected desktop hover entry and reduced-glass spotlight behavior. Device layout, keyboard focus and accessibility checks remain owner QA. |

- The Glass corrections and R22–R25 await owner visual review. Bookmark snapshot sharing requires migration 046 and an owner preview and revocation walkthrough. [Sharing guide](collection-sharing.md) · [Local setup](local-development.md)

- Liquid UI 3.0 passed lint, strict TypeScript, 79 selected Vitest tests, one cache guard test, 62 disposable PostgreSQL cases and one isolated Webpack build on Node 22.24.0. The initial Archive assertion passed after the empty-state correction. The current local verification made no working database writes and introduced no migration. [Liquid UI 3.0 and audit](UI_LIQUID_3.md) · [Storage maintenance](local-storage.md)

- RC checks passed for lint, strict TypeScript, 21 targeted tests on Node 22.24.0, package and lockfile consistency, documentation links and QA evidence references. `npm audit` reported zero advisories on the unchanged dependency tree.
- The verified Webpack build, 184 unit tests, 85 isolated PostgreSQL cases, extension/fetch build, native restore and local compiled HTTP rehearsal are 7F evidence. 7G changes are limited to packaging metadata, preflight tooling, tests and docs. The application build, full database suite and backup drill were carried forward.
- The original 7G rehearsal returned HTTP 200 for liveness and readiness with `41/41` migration checksums. The December 12 review independently confirmed HTTP 200 readiness and `45/45` checksums on the current local database.
- Preflight now rejects reserved example domains, non-directory backup paths and malformed worker or network flags. Runtime readiness reports independently from the migration connection. Diagnostics omit credential values.
- The preserved 7F build references 335,034 raw bytes of route-manifest JavaScript for Home, 346,532 for Discover, 356,975 for Graph, 457,439 for Library, and 389,356 for My Orbit. These are unique files referenced by each route’s client modules. Transfer size and load latency need browser and target measurements. The prior build emits 36 client chunks totaling 2,007,062 bytes.
- Graph and paging bounds, current-publication checks and the PNG render/cache limits remain intact. Measure catalog search, graph expansion, recommendations, concurrent cold card requests, queue backlog and database connections on approved staging data and concurrency budgets.
