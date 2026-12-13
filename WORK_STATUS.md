# NetLore work status

## Vercel Hobby + Neon Free · December 13, 2026

**VERCEL + NEON FREE STAGING READY** for private configuration · [Operator steps, budgets and rollback](docs/free-staging.md). Hosted verification and owner QA pending. No accounts, deployment, expenditure, local migrations or publication.

- Two protected projects separate the pooled runtime from the direct, private hourly function. Scheduled grants exclude network work. The worker shares the persistent lock and existing queue, caps claims at eight, coalesces duplicate ticks and records success/failure in migration 050. Operations and readiness distinguish scheduled maintenance. Docker retains persistent mode.
- Local verification passed after correcting test expectations and a lint issue. 41 focused unit checks, 59 checks across ten disposable PostgreSQL suites (including migration checksums, role isolation, concurrency, recovery, catalog transfer and restore), lint, strict TypeScript and one isolated Node 22.24 Webpack build. Both JSON configs validated against Vercel's schema. Eight PowerShell blocks parsed. Build traces include share-card fonts and wordmarks.
- Revalidated the 228-record public manifest below. Development remains at 049. Rehearse Neon grants, TLS, pooled RLS, protection on both aliases, cold starts, actual scheduled delivery, PNG text, backup and restore before accepting staging. Keep registration, extension and network fetching off. Production launch remains blocked. See [Actions](https://github.com/Harsh-Tayal007/NetLore/actions/workflows/check.yml) for hosted CI.

## Staging release bundle · December 13, 2026

**STAGING RELEASE BUNDLE READY** · [e142f71](https://github.com/Harsh-Tayal007/NetLore/actions/runs/49111227459) · [Private staging runbook](docs/staging-release.md). No deployment, working-data changes, publication or Git history changes.

- Restricted local folder `%LOCALAPPDATA%\NetLore\staging-e142f71-20261213T132736Z` contains release.json, STAGING.md, the public catalog with checksum and a separate private backup. Transfer only the catalog pair. The 997,645-byte dump passed SHA-256 and pg_restore listing (1,117 entries). The live dump was not restored.
- Validated 228 published records against public database projections (113 Resources, 20 Fandoms, 30 Archive entries, 50 Creators, 15 Packs). Privacy checks passed. Catalog and lifecycle tests passed on disposable PostgreSQL. Live status showed 49/49 matching migrations, grants current, web live, worker offline. Start the local worker with `npm run dev:worker` when needed. Configure the [managed upgrade backup settings](docs/local-development.md#windows-managed-startup) before future local migrations.
- Static Compose, Docker stage, network and route checks passed. Seven runbook shell blocks passed syntax checks. Docker, Caddy and Railway runtime rehearsals pending. Require protected HTTPS, clean target Owner provisioning, running worker, off-host restore and alert drills, rollback and owner QA. Production signup stays closed pending real transactional email and launch approval. Isolated fetch remains disabled.

## Reject accidental Resource copies · December 13, 2026

- Migration 049 and the review page let Trusted Owners and Admins reject their own unclaimed, unreviewed, unchanged edits with an audited reason. Compares the full proposal with its original published base even when stale. Independent mode, publication, claim, revert and high-risk restrictions remain intact.
- Owner completed cleanup. Read-only verification found all 49 migration checksums current, all three accidental copies rejected with reasons and MDN revision 2 live with DevDocs and web.dev. Trusted publishing remains active. The five catalog modules have 228 published records and no pending proposals, Fandom links or drafts.
- Passed 13 focused unit tests, 12 disposable PostgreSQL checks across editorial, sharing and production including restore, focused lint, strict TypeScript and an isolated Webpack build. Check [NetLore checks](https://github.com/Harsh-Tayal007/NetLore/actions/workflows/check.yml) for the hosted result on main. Broader owner QA and private staging remain pending.

## Resource proposal navigation · December 13, 2026

- Fixed Continue activating Submit for review as the evidence step changed. The controls have distinct keys and Continue cancels native activation. Five focused tests, targeted lint and strict TypeScript passed. No build for this form correction. PENDING OWNER QA.
- Read-only comparison found two pending MDN edits and one web.dev edit identical to their published snapshots. The subsequent DevDocs edit was published separately.

## Pending Fandom approvals · December 13, 2026

- PENDING OWNER QA. Read-only check found 17 pending Resource links, no pending Archive links and no pending Resource proposals. Review queue previously counted proposals only. Overview and Review queue now surface pending links by fandom, with direct links from Fandom management.
- Content Studio → Review → Associations now validates imported Resource links against the current policy, fandom revision and link token. Inspect, select eligible links, confirm approval and verify the count falls. Individual Resource and Archive approvals stay in the fandom editor. No live approvals, migrations or policy changes.
- Passed 22 workspace/Stepper tests, 6 contrast tests, 14 disposable Fandom PostgreSQL tests, strict TypeScript, lint, npm dependency check and isolated Webpack build. No browser QA.

## First Resource alternatives · December 13, 2026

- Local correction, pending owner QA. All eight pending proposals only add an alternative to revision 1. Individual and batch review now supply an audit reason when the note is blank for this routine change. Other revisions, protected decisions and rejections retain their reason requirements.
- Read-only inventory showed 228 published records including 50 Creators and 15 Starter Packs. No drafts were published or migrated. Four focused unit tests, six disposable editorial PostgreSQL tests, strict TypeScript and lint passed. No production build or browser run for this correction.
- Reload Content Studio → Review → Resource alternatives, reselect and validate. Confirmation should enable Publish without a typed note. Verify a mixed batch with an ordinary revision still requests a reason.

## S3 hosted CI and private staging preparation · December 13, 2026

- Private GitHub main is connected. Hosted checks exposed the missing npm 11 WASI lock entry, Docker bridge addresses rejected by the loopback seed guard and a stale test expecting Editor publication. Repaired the lock, switched CI to native disposable loopback PostgreSQL with restore, and asserted Editor denial before Admin approval. Use the [hosted check for the selected SHA](https://github.com/Harsh-Tayal007/NetLore/actions/workflows/check.yml) as the release gate.
- [Managed Windows startup](docs/local-development.md#windows-managed-startup) verifies the cluster, checksums and worker permissions. Pending upgrades of existing databases require stopped clients and a fresh verified dump. Operations shows minimum readiness only. Use `npm run dev:status` for full local checks. No migration applied to working data.
- Live check showed 48/48 matching checksums and current grants. Two workers reported. The newer process held the only worker lock. Stop the pre-upgrade worker from its original terminal and recheck after 90 seconds. Neither process was terminated.
- 113 Resources, 20 Fandoms and 30 Archive entries published. No published Creators or Packs. The current backup verified, no staff batches in the last hour and no dependency receipt for the current manifest. [Confirm the dependency import and review drafts](docs/content/initial/README.md#complete-the-current-local-intake). No working import or publication ran.
- Local lint, strict TypeScript and 19 disposable PostgreSQL tests passed across contributors, lifecycle, worker and production including restore. The [Linux Compose procedure](docs/production-deployment.md#private-linux-host) awaits an approved host. Docker/Caddy, protected HTTPS, clean account provisioning, mail, off-host recovery, alerts, rollback and owner device QA remain outstanding. No deployment or public launch.

## S1–S2 local acceptance and GitHub handoff · December 13, 2026

**Ready for an owner-authorized GitHub push and private staging. Owner visual QA, hosted CI and target rehearsal pending.**

- **Database and worker:** All 48 applied migration checksums match. The dedicated worker role can record heartbeats and clean stops. Two local processes were reporting, including one started before the upgrade, while exactly one held the database lock. Operations and `dev:status` now warn on multiple recent reports. Stop the older process in its original terminal. The disposable rehearsal reused the healthy app, rejected a duplicate worker before it reported, and verified clean stop and stale/offline states.
- **Content:** 113 published Resources, 20 Fandoms, 30 Archive entries, zero Creators or Starter Packs. One MDN Creator draft exists. There are five approved and zero pending Fandom resource links, and two approved Resource alternatives. No Dependency receipt exists for the current manifest. The older receipt and saved plan predate current publications. Next action is **Content Studio → Dependencies → Process all eligible dependencies**, then explicitly review and publish eligible drafts and approve proposed links. [Owner sequence](docs/content/initial/README.md#complete-the-current-local-intake)
- **Verification:** Lint, strict TypeScript, 16 focused Vitest and 29 disposable PostgreSQL tests passed. Unit discovery excluded all database suites. One isolated Webpack build passed. GitHub and Compose YAML were checked locally. No working migration, publication, remote push or deployment ran.
- **Handoff:** CI uses one least-privilege job for main pushes and pull requests targeting main. Superseded same-ref runs are cancelled. The staged and historical audit covers private data, credentials and generated files. [Private GitHub and staging checklist](docs/github-handoff.md)
- **Remaining gates:** Confirm hover, Dock, Folder, Stepper and share revocation on owner devices. Rehearse private staging with clean roles, real TLS, transactional email, backup recovery, external alerts and rollback. Keep isolated fetch gated.

## D1–D10 final QA and private staging handoff · December 13, 2026

**Ready for private staging configuration. Target rehearsal, owner QA and public launch approval pending.**

- **D1/D9:** Fixed the Fandom search error's accessible association. Cleaned up test discovery so Vitest and the Node cache test each run under their own runner. Updated stale assertions for accessible search field IDs and the supplied Stepper palette. Lint, strict TypeScript, 228 Vitest cases, the Node cache test, eight disposable PostgreSQL suites (54 cases including native backup/restore), npm advisory check (zero advisories) and one isolated Webpack production build passed. The first runs identified stale assertions and test timeouts. The amended suites passed on rerun.
- **D2:** The local check found one reporting worker, one prior startup that stopped reporting within a second, and older offline rows. Migration 047 adds terminal state and excludes stopped/failed workers from readiness. The worker holds a direct PostgreSQL session lock. The startup guard reuses a healthy app in `dev:all`; disposable checks verified duplicate worker refusal, shutdown and refusal to take an unrelated port.
- **D3/D7:** Migration 046 and Trusted publishing remain active locally. Public totals are 113 Resources, 20 Fandoms, 30 Archive entries and zero Creators, Packs or Lost & Found records. There is one Creator draft, zero Pack drafts, five published and zero pending Fandom resource links, and two published Resource alternatives. The [catalog transfer](docs/editorial-catalog-transfer.md) validates a public-only snapshot, plans and applies bounded draft batches, preserves existing target records, and waits for published dependencies. Verified between two disposable databases. No working data or production catalog changed.
- **D4/D6/D8:** Checked the initial Git history, ignored private/generated paths, README script names and portable configuration. Added private security reporting and issue guidance. Local HTTP checks covered 24 routes including both health endpoints. Docker and Caddy executables were unavailable, so Compose execution remains pending. Preflight rightly failed on local HTTPS/auth, contact, backup directory and migration history (46/48). [Staging options](docs/staging-options.md) · [Commands and environment](docs/production-deployment.md)
- **D10:** Next gate is private staging configuration and rehearsal. Run the route-specific owner walkthrough, verify clean staff provisioning, TLS and cookies, backup restore and erasure replay, alerts, legal/licensing approval and email before opening registration. Keep the Linux fetch gate off until separately verified. [Owner QA](docs/release-qa.md)

## Final interaction polish and local baseline · December 12, 2026

**Technically verified. PENDING OWNER QA. Public launch blocked.**

- Added shared hover timing to the five desktop menus, with Radix keyboard and click controls, delayed pointer travel, coordinated animated panels and reduced-motion styling. Fixed spotlight effects that persisted with reduced glass. The Dock, Folder and Stepper retain their existing integrations.
- Added `dev:worker`, `dev:all`, `dev:status` and `db:stop`. The Windows supervisor manages its own Next.js and worker processes and keeps PostgreSQL available on Ctrl+C. Ordinary startup leaves the schema intact. Worker startup uses safe diagnostic events. [Local startup](docs/local-development.md)
- Local PostgreSQL and Next.js answered on 5432 and 3000. The worker role authenticated and had queue grants. No local worker process was running. The latest heartbeat was December 5 at 02:40 UTC. The worker lifecycle was verified with disposable data. Mutuals reminders remain owner-scoped in-app due items. Outbound monitoring remains gated.
- Migration 046 and Trusted publishing are active. Read-only inventory found 113 Resources, 20 Fandoms, 30 Archive entries, one Creator draft, and no public Creators, Packs or Lost & Found requests. The manifest comparison found 20 missing Fandom links and 11 alternatives with public endpoints. Three packs still require published Creator records. [Editorial and launch status](docs/release-candidate.md)
- Lint and strict TypeScript passed after correcting a Radix type adaptation and Node globals. Nine focused Vitest tests, 12 worker database tests, 14 fandom database tests and one isolated Webpack build passed. The script rejected unsafe database targets and propagated a Next.js startup bind conflict. No working database migration, job writes, publication or deployment.
- Initial local baseline authorized after review of 682 staged paths, including seven byte-identical supplied brand SVGs. The full initial index whitespace check flagged existing blank lines at EOF. Migration, vendor and other existing source bytes were retained. Keep the candidate local until separately authorized.
- Manual QA: check mouse hover and keyboard dismissal for every group in both themes, switch reduced glass, check the mobile Dock, and verify `dev:all` shutdown and Operations status. The next gate is owner QA and private staging. [QA matrix](docs/release-qa.md)

## Glass refinements, bookmark sharing, Git readiness · December 12, 2026

**QG1–QG8 ready for owner review. Review Gate 1 visual acceptance and the initial Git commit are pending.**

- **QG1:** Traced internal card scrollbars to the Border Glow content wrapper's `overflow-auto`, including nested instances in Tools. Removed the scroll wrapper behavior and moved repeated cards to CSS edge illumination. Desktop navigation uses a single trigger per section with coordinated Radix menus. The mobile Dock, Folder and Stepper remain in place.
- **QG2:** Added shared compact, secondary and outline actions. Share triggers share one icon and alignment. Resource actions wrap and Tools uses the common search field.
- **QG3:** Extended collection sharing with a confirmed preview, explicit URL and optional metadata selection, expiry, revocation and regeneration. Migration 046 preserves legacy links. The working schema is owner-applied. [Sharing and privacy](docs/collection-sharing.md)
- **QG4:** Resource details use a shared hero, distinct availability messages and compact actions. Home uses a stack of real public records, the shared category rail and a branded footer.
- **QG5:** Rewind has year jumps, active-year tracking and source-linked timeline groups. Shared surfaces extend across workspaces. Account Appearance persists reduced glass through the server-rendered theme. Original Folder and Stepper engines remain in use.
- **QG6:** Verified the existing Git root and configured author. Reviewed 679 staged files (approximately 4.09 MB) for credential patterns, private or generated artifacts, original artwork bytes and large files. No findings in the scoped review. Automatic approval review rejected the initial local commit because it could not verify a direct commit request. The staged baseline remains available. No remote was configured.
- **QG7:** Windows startup, explicit migration and read-only status scripts added. Verified PostgreSQL status on port 5432, rejection of a non-loopback database and idempotent environment-file setup. The rewritten README links to first-time setup, PostgreSQL roles, migrations and operations. [Local development](docs/local-development.md)
- **QG8:** Lint, strict TypeScript, 70 focused Vitest cases, 29 disposable PostgreSQL cases, dependency installation compatibility and one isolated Webpack production build passed. Earlier release and production fixtures were updated to select Independent review explicitly and expect schema 046. Discover, Tools and Privacy returned HTTP 200. The working database remains on 045. Browser interaction, accessibility, device performance and launch gates remain pending. [Review matrix](docs/release-qa.md)

## Phase 3 Glass · Review Gate 1 · December 12, 2026

**R18–R21 implemented. PENDING OWNER QA. R22–R25 await acceptance.**

- R18 and R19 add the blue and teal canvas, shared 1200 px shell, layered glass and frosted tiles, Newsreader display type, shared search controls, rail and sliding indicators. System and CSS reduced-transparency fallbacks are in place. The persistent Account setting belongs to R25.
- R20 shows primary navigation when the header fits, retains compact Card Nav and the mobile Dock and More sheet, and adopts the supplied wordmarks and marks for site and staff chrome, authentication, favicon, PWA, extension and share cards. [Asset provenance](docs/branding.md)
- R21 gives Discover the shared hero, auto-applying sort, fixed-size category rail tiles, title monograms and consistent entry actions. The directory omits unknown pills and retains URL-backed sort, query, paging and Grid/Compact.
- Lint, strict TypeScript, 46 focused Vitest tests, seven disposable PostgreSQL tests, the extension build and one isolated Webpack production build on Node 22.24.0 passed. Emitted gzip totals increased by 2,431 bytes of JavaScript and 2,525 bytes of CSS. The current dev server returned HTTP 200 for Compact Discover, the dark wordmark and the versioned manifest. Browser performance and accessibility measurements remain pending.
- Read-only inventory confirmed 113 Resources, 20 Fandoms and 30 Archive records. Creators, Starter Packs and Lost & Found have zero published records. No schema or working database changes. Review the actual UI in both themes before R22. [Phase 3 spec](docs/UI_REHAUL_3.md) · [Owner QA](docs/release-qa.md)

## Codebase audit, storage and Liquid UI 3.0 · December 12, 2026

**Q1–Q10 implemented and technically verified within the documented test scope. PENDING OWNER QA. Public launch blocked.**

- Reclaimed 3.08 GB of verified generated data. NetLore measured 9.07 → 7.33 GB and AniZuya 6.45 → 5.06 GB. Added dry-run cache cleanup and automatic disposable PostgreSQL cleanup after verified shutdown. [Measurements and exact paths](docs/local-storage.md)
- Added Liquid surfaces across the public shell, Home, public listings and search, Library, Mutuals, graphs and Content Studio. The Dock, Card Nav, Folder, Stepper, authorization and editorial behavior remain in use. No vendor or dependency changes. [Design and audit](docs/UI_LIQUID_3.md)
- Corrected the Archive search empty state and parallelized the public graph and catalog queries. The scoped audit found no confirmed critical or high-severity defect. Content Studio throughput, device performance and end-to-end assistive technology remain staging or owner QA.
- Lint, strict TypeScript, 79 focused Vitest tests, one Node cache guard test and 62 disposable PostgreSQL cases passed. The first database invocation used an unknown suite name after six successful suites. The Archive assertion failed once and passed after the copy fix. The runner removed each disposable cluster. One isolated Webpack build passed on Node 22.24.0. `npm ls --depth=0` exited 0 and reported two extraneous optional-package entries. No dependency installation or advisory re-audit was performed.
- Read-only local checks reported HTTP 200 readiness, 45/45 matching migrations, Trusted publishing and 163 public records. No migration, working database writes or public deployment. Next gate is owner QA across both themes and production staging. [QA matrix](docs/release-qa.md) · [Launch blockers](docs/release-candidate.md)
- The older Turbopack dev process returned HTTP 500 for the Liquid stylesheet import. Direct Tailwind compilation emitted the Liquid rules. Restarted the confirmed NetLore dev process on port 3000 and verified HTTP 200 with homepage content. Owner visual QA remains pending.

## Dependency processing

**Technically verified. PENDING OWNER QA.**

- Content Studio → Dependencies now offers **Process all eligible dependencies** with a live confirmation summary. It uses the active Owner/Admin session, verified local backup and existing staff quota. It includes source-checked prerequisite Resources such as MyAnimeList.
- Each confirmed batch handles up to 50 rows. The dialog refreshes eligibility after commits, reports confirmed outcomes and remaining work, and links to draft review. Reopening the plan resumes with current eligibility. Manual revisions such as MDN link directly to the existing proposal editor.
- Lint, strict TypeScript, 17 focused Vitest tests, 14 disposable PostgreSQL tests and one isolated Webpack build passed. The database suite covered scope, authorization, quota, idempotent retries and draft-only creation. The working catalog awaits the first Owner-run batch. Start with `npm run dev` if needed. Next gate is owner QA. [Editorial guide](docs/content/initial/README.md)

## Final content integration · December 12, 2026

**Local integration verified. PENDING OWNER QA and authenticated dependency import. Public launch blocked.**

- Read-only checks confirmed migration 045 and 45/45 matching checksums with Trusted publishing active. The public catalog has 112 Resources, 20 Fandoms and 30 Archive entries. Creators, Starter Packs and Lost & Found have zero public records. The MDN Creator draft is eligible, and there are five published Fandom resource associations and two published Resource alternatives.
- Source-checked MyAnimeList against its developer listing and refreshed the manifest. The plan now has 90 ready rows (MyAnimeList plus the 89 previously identified dependencies), one eligible draft, six blocked rows, five source-review exclusions and zero conflicts. The configured local backup verified. The CLI has no authenticated session, and no dependency batch was recorded.
- Start with **Content Studio → Import → Resources** for MyAnimeList, then prepare the 89 dependencies in draft-only batches of up to 50. The AniList and MyAnimeList alternatives await MyAnimeList publication. Three packs await `franchise-gintama`, `franchise-one-piece` and `project-debian`. The MDN revision payload passed validation with only `devdocs` added and `web-dev` retained. The editorial guide records the exact proposal steps. [Editorial guide](docs/content/initial/README.md)
- Fixed onboarding progress that counted proposed Fandom links as reused before approval. Dependencies now distinguish importable rows, unpublished targets and manual editorial work. The existing fandom editor remains the place to decide proposed links.
- Loopback checks verified Discover, Fandoms, Archive, search, recommendations, the Gintama public graph and sharing. Search and sitemap contained all 162 published records. Creator and Starter Pack indexes answered, and the Creator draft was excluded from public access, sharing and sitemap. No duplicates or unavailable current relationships were found in the checked records.
- The integration correction passed lint, strict TypeScript, 13 disposable PostgreSQL fandom tests and one isolated Webpack build. The subsequent editorial update passed manifest validation, three focused tests and targeted lint. The live check found MDN in search, graph, sharing and sitemap and returned five recommendations related to MDN. MyAnimeList remains absent from the published catalog and sitemap. Local production preflight passed the Node and migration checks and failed for production HTTPS/auth configuration, public operator contact and restricted backup path. Production staging, recovery, alerts, legal approval and Owner QA are pending. [Release candidate](docs/release-candidate.md)

## Publication confirmation

**Technically verified. PENDING OWNER QA. Migration 045 verified on the working database.**

- Routine first publication for Resources, Fandoms, Archive, Creators and Starter Packs uses a summary, confirmation checkbox and optional collapsed note in individual and bulk workflows. The database records the automatic publication reason and saves any note in staff audit history. Resource revisions, rejections and other protected workflows keep their existing reason requirements.
- `npm run lint`, `npm run typecheck`, 26 focused Vitest tests and 21 disposable PostgreSQL tests passed. Tests covered first publication without a reason, optional note persistence and privacy, protected decisions, and the migration upgrade. Production build skipped for this focused correction. Publication tests used disposable fixtures.
- Run `npm run db:migrate` and restart `npm run dev`. Verify the optional note in individual and bulk publishing, a required reason in Resource revision and rejection review, and confirmed publication feedback. Next gate is owner QA. [Editorial guide](docs/content/initial/README.md)

## Trusted publishing and Content Studio review

**Technically verified. PENDING OWNER QA. Migration 044 verified on the working database.**

- A read-only check verified migration 043 and the persisted Trusted policy. The current Studio service found 103 routine Resource proposals, 19 Fandom drafts and 30 Archive drafts eligible in the live Owner session. The reported denial did not reproduce. The working database was queried read-only.
- Migration 044 shares the Resource eligibility decision across the individual review, the bulk check and the locked write. Existing Owner/Admin publishing policy, source validation, revision checks and protected decisions remain enforced. Creator and Starter Pack detail and batch views share their dependency checks.
- Overview and Review show policy and publishing access. The Owner can confirm a policy change in place. Review shows aggregate counts and individual reasons, keeps up to 25 selections across pages, and provides a source inspection drawer. Results appear after the server confirms the batch.
- Lint, strict TypeScript, 26 targeted Vitest tests, 21 disposable PostgreSQL tests, and one isolated Webpack build passed. The database suites covered self-publication of existing Owner/Admin drafts, policy changes, protected changes, contributor denial and the 44-migration upgrade. Checked text and action contrast at 6.36:1 or higher in both themes.
- From the repo root, stop the old dev process, run `npm run db:migrate`, then run `npm run dev`. Sign in as Owner, open `/admin/content?view=review&module=foundation`, confirm Trusted publishing, and inspect and validate selected drafts before publishing. Check the server result and then open Dependencies. Next gate is owner QA. [Editorial guide](docs/content/initial/README.md)

## Admin Experience V2 layout corrections

**Technically verified. PENDING OWNER QA.**

- Content Studio now uses a container-sized Stepper rail with a separate pane and a glider bounded by its track. The rail switches to a compact horizontal layout below 640px of available space. The overview shows one action for the displayed stage. Recorded import and publication progress determines completion, and completed stages remain inspectable.
- Staff dialogs use horizontal steps with vertical scrolling for long content. Draft controls stay mounted through Back navigation. The overview has compact metrics, published and draft counts, and per-stage module counts. The five specialized content routes remain accessible from a collapsible Content Studio group.
- `npm run lint`, `npm run typecheck`, and 18 targeted Vitest tests passed. Width calculations covered 320, 375, 430, 768, 1024, 1366 and 1920px, including the sidebar. Checked text and action contrast in both themes at 6.36:1 or higher. One isolated Webpack production build passed on Node 22.24.0.
- Manual QA: open `/admin/content` in both themes. Inspect a completed stage, resize with the staff sidebar open and collapsed, and backtrack through single and bulk publication, import, dependency and draft flows. Check that long dialogs scroll and inputs persist. Existing migration 043 is required if still pending. No new migration. Working database untouched. Next gate is owner QA.

## Admin Experience V2

**Implemented. Working database migration and owner QA pending.**

- Migration 043 defaults to Trusted publishing and adds an auditable, Owner-only switch to Independent review. Routine Owner/Admin publication, stale revision checks and dependent record checks use the existing database entry points. High-risk Resource revisions, ratios and separately protected decisions keep their independent review rules. [ADR 0014](docs/adr/0014-trusted-editorial-publishing.md)
- Content Studio at `/admin/content` contains the editorial inventory, intake review, import plan and dependency groups. The real React Bits Stepper runs the guided workflows and new Fandom, Creator and Starter Pack forms. The older onboarding URL forwards to Studio. Specialized editors own full history and sensitive publication flows.
- Lint, strict TypeScript, 20 targeted tests, 21 disposable PostgreSQL tests and one Webpack production build passed. The database tests verified a populated 042→043 upgrade, existing Resource proposals and audit rows, protected review, and native backup/restore. Stepper accent contrast measured 6.79:1 in Porcelain Light and 7.86:1 in Obsidian Dark.
- The working database remains at its previous schema with the existing drafts and publications. Run `npm run db:migrate` and `npm run dev` to start owner QA. Confirm Trusted publishing with a routine draft, try Independent mode, inspect a higher-risk item, and verify review results and dependency progress. Public launch remains pending.

## Bulk content onboarding · 7G follow-up

**Initial eligible drafts imported with the dedicated staff budget. PENDING OWNER QA.** [Onboarding and review guide](docs/content/initial/README.md) · [Owner QA](docs/release-qa.md)

- Migration 042 adds transaction-bound Owner/Admin import batches with an audit record, up to 50 records per batch and six batches per hour. The standard contribution budget stays in effect. The local browser import uses the existing live session and verifies the configured backup.
- The batch review workspace links from Resources, Fandoms, Creators, Archive and Starter Packs. It filters manifest drafts, previews evidence, indicates eligibility and confirms per-record publication. Existing independent-review functions enforce authorization, stale revision checks and publication rules. High-risk Resources and ratios remain in individual review.
- A fresh private backup passed checksum and restore catalog verification before applying 042. Backup and CLI receipts are under the user profile at `AppData/Local/NetLore/Backups/staff-import-611f6a739d4c4878b5a734a4c86f61d5`. The verified backup folder is `netlore-2026-12-10T17-20-26-818Z`. Configured the local server to use it and the installed PostgreSQL tools.
- Two authenticated `apply-staff resources` runs created 50 and 48 proposals with zero conflicts. The final plan shows 103 Resource proposals, 19 Fandom drafts, 30 Archive drafts and one Creator draft. Four unverified Resources remain excluded. The public catalog matched the pre-import snapshot, including Gintama revision 4. The dependency run created zero drafts; 49 Creators, 15 Starter Packs, 20 associations and 10 alternatives await publication.
- Lint, strict TypeScript, 10 targeted tests, 18 disposable PostgreSQL tests and one isolated Webpack build passed. Restart dev to load backup configuration. Open `/admin/content-onboarding?view=review` as an independent owner or administrator, inspect evidence, and confirm selected approvals. Resume dependencies after their targets publish. Staging and launch remain pending.

### Original import · historical

- Added a live-session owner/admin bulk plan and resumable draft import across taxonomy, Resources, Fandoms, Archive, Creators, Starter Packs, associations and alternatives. Uses existing independent editorial approval. Admin → Content onboarding shows source review, dependencies, conflicts and review links.
- Source review cleared 11 of 15 Resource leads and all four Archive leads. The manifests contain 107 checked Resources, four unverified Resources, 20 Fandoms, 50 Creators, 30 checked Archive entries and 15 Starter Packs.
- The earlier backup used `postgres`. The existing `netlore_local_admin` login authenticated against `127.0.0.1:5432/netlore` on PostgreSQL 17.12. Runtime and migration logins reach the same instance, with 41/41 matching migrations and 36 forced-RLS tables.
- `db:backup -- create` and `db:backup -- verify` passed. The private Windows backup directory has a restricted ACL. The SHA-256 and restore catalog verified for database `netlore`. Backup under the user profile: `AppData/Local/NetLore/Backups/editorial-12efdb52ae1840f4a56e5aa4dd5e6d16/netlore-2026-12-10T16-56-50-521Z`.
- Authenticated `content:import -- plan all` passed against `netlore` with 41 matching migrations and zero conflicts. Two `apply foundation` batches created 31 taxonomy terms, five Resource proposals, 19 Fandom drafts and 30 Archive drafts. `apply dependencies` created one Creator draft. The final authenticated plan confirmed all 55 drafts. The published catalog stayed at nine Resources and one fandom, with Gintama at revision 4. Four matched Resources and Gintama were reused.
- Four unverified Resources stayed excluded. The hourly editorial submission limit deferred 98 Resource proposals, with the active window resetting December 10, 2026 at 11:32:52 p.m. IST. Publication dependencies left 49 Creators, 15 Starter Packs, 20 associations and 10 alternative proposals pending. Three more dependent records were skipped because their source is unverified. Private plan and apply receipts are in the `receipts-20261210-223203` sibling of the verified backup.
- Lint, strict TypeScript, manifest validation, 16 targeted tests and 12 disposable PostgreSQL tests passed. Tests covered authenticated read-only planning, cross-role denial, draft creation, idempotent reruns, independent publication, dependency resumption and published integration. The isolated Webpack build passed on Node 22.24.0 after retrying the Windows output-directory permission error.
- Onboarding row keys now include the taxonomy group, so Directory and Fandom categories can share a slug. Targeted lint, strict TypeScript, and all 12 disposable PostgreSQL tests passed, including the duplicate-key regression. Owner browser check is pending.
- Manual QA: open `/admin/content-onboarding` to review drafts and evidence. A separate authorized reviewer publishes through `/admin/reviews`, `/admin/fandoms`, `/admin/archive`, `/admin/creators` and `/admin/starter-packs`.
- Next gate: resume `apply resources` after the hourly reset and `apply dependencies` after target publication, using a current staff session and verified backup. Staging and launch remain pending.
- The owner's PowerShell retry reached the authenticated Resource importer and reported zero new proposals, 98 rate-limited, four skipped, and zero conflicts before the hourly reset.

## Initial content preparation · historical

[Draft manifests and editorial order](docs/content/initial/README.md) · [Owner QA walkthrough](docs/release-qa.md)

- Prepared 111 resources (96 source-checked), 20 fandom references (19 new drafts and preserved Gintama), 50 source-checked Creator references, 30 Archive leads (26 source-checked), and 15 dependency-validated Starter Packs. Lost & Found and Insane Ratios await genuine submissions or evidence.
- Read-only planning found four published resource reuses and the published Gintama hub. The packs, 12 alternatives and 83 Creator links await publication of their targets. The existing working database was preserved. Optional staging import writes drafts under the existing independent review workflow.
- Public empty states now offer scoped reset, browse, handbook or recovery actions across Creators, Starter Packs, Archive, Lost & Found, graph, recommendations and Fandoms. Verified five local HTTP responses and their expected messages or links.
- Lint and strict TypeScript passed. 33 targeted tests and 11 disposable PostgreSQL tests passed. All 19 new fandom payloads validated against the existing importer, the emitted One Piece file passed the importer CLI, and one isolated Webpack build passed on portable Node 22.24.0.
- Owner QA and staged editorial review remain pending. Approved HTTPS host, operator contact, off-host recovery and alerts, legal sign-off and an independent reviewer remain release gates. Verify real email delivery before opening registration.

## Current release decision · 7G

**NetLore 1.0.0-rc.1 is ready for owner review. Public launch is blocked.** [Release decision and inventory](docs/release-candidate.md) · [Owner QA matrix](docs/release-qa.md) · [Staging and environment](docs/production-deployment.md)

- Current behavior uses live-session RBAC for staff. Optional sign-in MFA and sensitive account verification are separate. The mobile shell has five labeled actions and grouped More. Desktop Library uses the original Folder engine with static touch tiles. Keep the recorded owner acceptances and pending reviews as scoped below.
- 7G hardened the production preflight and validated the package and lockfile version. Lint, strict TypeScript, 21 targeted tests, QA/doc references and lockfile checks passed. The registry audit found zero advisories. The 7F application build, full suites and isolated restore are carried forward. Docker, hosted CI and target TLS remain pending.
- The working database has 41/41 matching migrations. Both localhost health endpoints returned 200. Read-only inventory found 9 resources and 1 fandom, including published Gintama. Creators, Starter Packs, Archive, and Lost & Found each have zero published records. No working data was changed.
- Preflight on local configuration correctly fails production origin, operator contact and backup-directory checks. Owner QA, staging, legal review, off-host recovery and alerts, independent editorial staffing, and real delivery before opening registration are still pending. Optional network tools, standalone Markdown editing, and annual recaps remain deferred.
- Run `npm run dev` for owner QA. The next gate is owner acceptance, then private staging. Public access requires separate authorization after applicable gates pass.

The sections below record checkpoints as they stood at the time. Older TOTP requirements, previews, build blockers, draft counts and references to the next checkpoint are historical.

## Phase 7 Production readiness · historical 7A–7F

**7A–7F repository work implemented. PENDING OWNER QA and target environment rehearsal.** Prior owner QA remains open.

| Checkpoint | Implementation and remaining check |
| --- | --- |
| 7A Security | Global response protections, production secret and connection validation, bounded share-card concurrency and static-only offline caching. Existing live RBAC, publication and owner checks remain in force. Staged cookie, stricter CSP and ingress capacity checks are pending. [Security review](docs/production-security.md) |
| 7B Reliability | Migration 041 adds schema and optional worker-heartbeat readiness. Worker logs use structured event codes. Disposable concurrent upgrade, backup checksum, restore, owner isolation and erasure replay passed. External alert delivery and off-host backup rehearsal remain pending. [Recovery gates](docs/release-gate.md) |
| 7C Performance | Bounded PNG cache and sitemap queries. Public card requests still recheck publication. The isolated client chunks total 2,007,062 bytes across 36 files versus 2,007,042 across 36 before Phase 7. A single cold PNG measured 3,781 ms including startup under concurrent test load. Twenty cache hits averaged 0.005 ms inside the renderer. Production traffic and large-catalog measurements remain pending. |
| 7D Legal and privacy | Expanded policy drafts, guidelines, operator Contact, and downloadable package and font notices. Owner/legal approval, retention and contact configuration remain pending. [Review checklist](docs/production-legal-review.md) |
| 7E SEO | HTTPS canonical configuration, robots, published-only sitemap with Lost & Found, site structured data and explicit private route indexing controls. Published/withdrawn projection and local HTTP checks passed. Production crawler and owner accessibility review remain pending. |
| 7F Deployment | Non-root Node 22.24.0 image recipe, private PostgreSQL/worker network, opt-in Caddy ingress, CI recipe, operator preflight and deployment runbook. YAML parsed. Docker was unavailable and hosted CI, TLS and live deployment were not run. [Deployment rehearsal](docs/production-deployment.md) |

- Lint, strict TypeScript, 184 unit tests and 85 isolated PostgreSQL cases passed across full and targeted runs. Verified migration 040→041, secure role boundaries, native PostgreSQL 17.12 backup/restore, extension build and manifest, fetch build, lockfile/dependency compatibility, 43 local documentation links, npm audit with zero advisories, and one Webpack build on portable Node 22.24.0.
- The compiled app returned HTTP 200 for Discover, liveness, readiness, robots, sitemap, license notices and login against isolated PostgreSQL. Verified HSTS and login noindex headers. Disposable clusters stopped. The working database was untouched and needs owner-applied migration 041.
- Owner QA: apply `npm run db:migrate`, run `npm run dev`, and check Discover, signed-in Library and staff permissions, withdrawal in search/share, offline fallback, policy pages and notices on mobile and desktop.
- Launch gates include approved host/domain/TLS, real operator contact, legal sign-off, staging recovery and alerts, initial owner plus an independent reviewer, and real email delivery before opening registration. Optional outbound fetch remains gated by Linux isolation attestation.
- Next checkpoint is 7G Final Owner QA and Public Launch. Awaiting authorization.

## 6H Additional Utilities

**Technically verified. PENDING OWNER QA.** Phase 6 implementation is complete. Earlier pending QA remains open.

- The searchable Tools Hub groups 11 new browser-local utilities for URL editing and encoding, UTM links, QR, profile normalization, archive links, bulk link extraction and export, JSON, Base64, Unicode, and line comparison. The existing Timestamp Converter accepts X post URLs, and the existing bookmark converter handles HTML and JSON.
- Eligible URLs save to Library only on explicit request through the existing owner-scoped action. The archive tool builds a public lookup link without the supplied query or fragment. No migration, new dependencies, or configuration required. A standalone Markdown editor and preview was deferred.
- `npm run lint`, `npm run typecheck`, 38 targeted tests including contrast and handbook checks, 7 isolated PostgreSQL Library tests, and one isolated Webpack production build passed. The disposable database stopped. Working database untouched.
- Owner QA: run `npm run dev`. Check category search on mobile, edit a URL with repeated parameters, scan and download a QR, save an eligible URL and retry the duplicate, and verify bulk link download and archive lookup.

## 6G Sharing

**Technically verified. PENDING OWNER QA.** Earlier pending QA remains open.

- Six published record types use one Share dialog for canonical links, device sharing, and social composers. Compact, square, and landscape PNG previews use light or dark NetLore colors. Published metadata uses the local landscape card. Card generation rechecks publication and renders escaped text with Sharp 0.35.6 and local geometry.
- `/library/shares` creates and revokes unlisted snapshots of explicitly selected bookmarks that match published NetLore records. The public token response contains only the chosen title and current published record keys and titles. Raw bookmark URLs, notes, and private workspace data stay owner scoped. Withdrawing a record removes it from the snapshot. Collection deletion revokes its links.
- Apply `040_collection_shares.sql` with the existing migration configuration. No external service is required. PNG glyph availability follows server fonts, and device sharing follows browser support. Revocation controls live links, while saved copies may remain.
- Lint, strict TypeScript, 23 targeted tests including contrast and PNG dimensions, 14 isolated PostgreSQL tests, and one isolated Webpack production build passed. Disposable clusters stopped. Working database untouched.
- Owner QA: try Copy Link and device sharing, preview and download cards in both themes, and check a selected snapshot signed out before and after revocation.

## 6F Lost & Found

**Technically verified. PENDING OWNER QA.** Earlier pending QA remains open.

- `/lost-and-found` provides public search, kind and status filters, request tracking, evidence and approximate dates, and contributor suggestions. Archive, Graveyard, global search, and mobile More link to the workspace or relevant requests.
- `/admin/lost-and-found` provides session-gated independent owner/admin review and audited status changes. Duplicate constraints, verified contributor access, and existing contribution limits protect submissions. A Found decision requires a reviewed lead and a published record or reviewed archived version. Documented alternatives and existing monitoring status are shown separately.
- Migration `039_lost_and_found.sql` keeps drafts and leads in a restricted schema and exposes reviewed fields through the published catalog. Apply with `npm run db:migrate` using the existing migration configuration.
- Lint, strict TypeScript, 18 targeted tests, 13 isolated PostgreSQL tests, and one isolated Webpack production build passed. The handbook checks passed after the documentation update. The disposable cluster stopped. Working database untouched.
- Owner QA: submit and find a pending request, publish using a different owner/admin, review a lead through Possible Match and Found, and verify withdrawal in public search and Archive.

## 6E Recommendations

**Technically verified. PENDING OWNER QA.** Earlier pending QA remains open.

- Home shows up to five published recommendations. Resource, Fandom, Creator, Archive, and Starter Pack pages show related discoveries from editorial links and shared taxonomy, with an explanation on each suggestion.
- Personalization is opt-in and uses owner-scoped saved resources, tags on recent bookmarks, and followed fandoms. It excludes already-saved resources. Preference controls switch back to public suggestions, dismiss records, and restore dismissals. No private notes or Mutuals are used.
- `038_recommendation_preferences.sql` stores consent and up to 50 dismissals behind forced RLS. Account archives include the settings and account deletion clears them. Apply with `npm run db:migrate` using the existing migration configuration.
- Lint, strict TypeScript, 18 targeted tests, 11 isolated PostgreSQL tests, and one isolated Webpack build passed. The disposable database stopped. Working database untouched.
- Owner QA: check Home signed out, opt in on an account with saved links and followed fandoms, dismiss and restore a suggestion, and inspect related discoveries on a published record.

## 6D Public Knowledge Graph and mobile navigation fixes

**Technically verified. PENDING OWNER QA.**

- The mobile bar uses five equal-width destinations with compact labels, safe-area clearance, and the theme's contrasting foreground on Save. The owner accepted the preceding UI corrections apart from these mobile fixes.
- Discover and Search link to `/graph`. It supports search-to-focus, bounded cluster expansion, node-type filtering, radial and grouped layouts, pan and zoom, a minimap, and a list view that opens by default on narrow screens.
- The graph queries existing published projections for fandom and creator associations, starter pack records and fandoms, and resource alternatives. It omits spoiler-marked fandom links and unpublished endpoints. Private workspaces supply no graph data. No migration or new configuration was needed.
- Lint, strict TypeScript, 23 targeted tests (including contrast), and 11 isolated PostgreSQL tests passed. The single isolated Webpack production build passed and includes `/graph`. The disposable database stopped. The working database was untouched.
- Owner QA: run `npm run dev`. Check the bar at 320–430px in both themes, search for a published record and expand a linked cluster, switch layouts and filters, then review the list, details, and mobile controls.

## Critical UI integration corrections

**Owner accepted with two mobile follow-up fixes, tracked above.**

- Restored the labeled Home, Discover, Save, Library, and More mobile bar and grouped Radix sheet. The public desktop header uses React Bits Card Nav for the centered mark, hamburger, four destination cards, and right-side actions.
- The original desktop Folder engine uses its closed flap footprint at 57% scale. Real papers spread, zoom, and extract in place. Open activates the focused record. Actual drop targets use the existing owner-scoped Library move. Outside drops stay visual, and cancellation and same-folder drops preserve memberships. Mobile and empty tiles use static artwork.
- Lint and strict TypeScript passed. Six targeted suites passed 27 tests across the original run and focused rerun. Isolated PostgreSQL Library and organization suites passed 17 tests. One isolated Webpack production build passed. Working database untouched and no new migration.
- Owner accepted the desktop header, More sheet, and Folder interactions. The mobile bar geometry and Save icon needed follow-up.
- The repository has no commits to recover the prior mobile components from. The labeled layout was reconstructed with the existing shell and Radix primitives. The attachment contains the behavior brief. The original Folder implementation was verified against the saved upstream TypeScript snapshot.

## React Bits, 5F and 6A–6C

**Implemented and technically verified. PENDING OWNER QA.**

- **Component integration.** The owner QA corrections above revise the initial Folder, Dock, Card Nav, and Staggered Menu integration. [Component registry](docs/THIRD_PARTY_COMPONENTS.md) records current production usage, snapshots, and licenses.
- **Responsive review.** Added bounded navigation panels, safe-area Dock placement, input and dialog clearance, and translucent surfaces with reduced-motion support. Viewport and visual QA are pending.
- **5F Community integration.** Added published Creator and Starter Pack cross-links, fandom recommendations, and Home entry points for community and personal workspaces. Publication and moderation boundaries remain in force.
- **6A Browser extension.** The unpacked MV3 build supports page and context-menu saves with explicit approval and expiring Library-only credentials. Apply `036_extension_access.sql` with the existing migrator and set the exact extension origin. [Installation, approval and revocation](docs/browser-extension.md)
- **6B PWA.** Branded manifest, contextual installation and a versioned static-only worker ship in production. Offline navigation receives a generic fallback.
- **6C Advanced search.** Ranked public results and URL filters read published records. Private POST searches cover owner Library, Mutuals, identity history, circles and reminders. Migration `037_public_search_projection.sql` adds published Archive date metadata. [Search and installation](docs/search-and-offline.md)
- **Verification.** Lint, strict TypeScript, 25 targeted tests including contrast and handbook links, 28 PostgreSQL cases across disposable Library, organization and fandom databases, MV3 build and manifest, dependency compatibility, and one isolated Webpack production build passed. The changed extension collection lookup passed a targeted rerun. Disposable clusters stopped. Working database untouched.
- **Owner QA.** Check folder toggles and paper moves, mobile Dock and desktop navigation in both themes, published cross-links and withdrawal, unpacked extension approval and revocation, installed offline fallback, and public versus private searches. Earlier QA remains pending.
- Next checkpoint is 6D Public Knowledge Graph. Not started.

## 5E Community Moderation

**Implemented and technically verified. PENDING OWNER QA.**

- Reports for published Fandoms, Creators, Starter Packs, Resources and Archive entries share one queue. Members can select a reason and add a public evidence URL. The shared limiter and open-case deduplication apply across report types.
- Staff can filter, claim, assign, request corrections, and record audited decisions. Scoped moderators see only cases filed in their assigned fandoms. Owners and admins can withdraw the reported community revision. Affected authors can appeal through Rights requests, where a different owner or admin can restore the same revision. Resource rights removal and appeals use the existing flow.
- `npm run lint`, `npm run typecheck`, 17 targeted unit tests including contrast and handbook checks, dependency compatibility, 28 isolated PostgreSQL cases across two runs, and one isolated Webpack build passed. PostgreSQL checks covered live role and scope revocation, private report visibility, duplicate and rate limits, stale revisions, and appeals. Both clusters stopped. The working database was untouched.
- Owner setup: run `npm run db:migrate` for `035_community_moderation.sql`, then `npm run dev`. File a report from a public page, test assignment and scope with separate accounts, and verify withdrawal and appeal with two independent reviewers. Check filters and actions on mobile. Prior owner QA remains pending.

## 5D Visual Starter Packs

**Implemented and technically verified. PENDING OWNER QA.**

- `/starter-packs` supports search and composable fandom, tag, and record-type filters. Pack pages use local banner presets, ordered records, published creator accounts, and public attribution. Fandom overviews, Discover, the mobile Dock menu, and the sitemap link to packs.
- `/admin/starter-packs` supports tagged drafts, a published-record picker, ordering, removal, preview, and revision-checked independent approval and withdrawal. Migration `034_starter_packs.sql` uses typed references, existing fandom taxonomy, live staff roles, and audit events. Public views filter withdrawn records and hide packs tied to a withdrawn fandom. See the in-app Starter Packs handbook.
- Lint, strict TypeScript, 21 targeted unit tests including contrast and handbook checks, the installed dependency check, and one isolated Webpack build passed. Eight existing PostgreSQL cases passed in the first isolated run. The new publication case passed on a fresh cluster after fixing a SQL reference. Both clusters stopped. Working database untouched.
- Owner setup: `npm run db:migrate`, then `npm run dev`. Create and preview a pack as an editor, approve from a separate owner or admin, check filters, account links and mobile Dock, and withdraw the pack to verify it disappears. Previous owner QA remains pending as recorded below.

## Library and circle hover previews

**Technically verified. PENDING OWNER QA.**

- Replaced the shared Preview disclosure with up to three links revealed in place on hover or keyboard focus. Desktop cards reserve room for the previews. Dragging hides them and tapping opens the folder or circle. Updated the handbook and design references.
- `npm run lint`, `npm run typecheck`, 17 targeted UI, hierarchy, contrast and handbook tests, the installed dependency check, and the isolated Webpack production build passed. The working database was untouched.
- Owner QA: hover over a populated folder, Tab into its preview, drag a folder, and tap to open one on mobile. Repeat hover and focus on a Mutuals circle.

## Mobile homepage overflow

**Technically verified. PENDING OWNER QA.**

- Bounded the Home grid, hero, and stacked content tracks so the category strip stays inside the viewport and scrolls independently.
- Lint, strict TypeScript, all 11 targeted UI and contrast tests, and the installed UI dependency check passed. The isolated Webpack production build passed. No database checks were needed for this CSS-only fix.
- Owner QA at 320px and 375px: Home scrolls vertically, cards fit between the gutters, and the category row alone scrolls horizontally. At desktop width, check the existing bento and highlights layout.

## Current work — Fluid UI, administrative access, and 5C.2–5C.5

**Implemented and technically verified. PENDING OWNER QA.**

- Production build passed with `NETLORE_ISOLATED_BUILD=1` and the direct Next.js `build --webpack` command. The dedicated `.next-production` directory and TypeScript config separate generated route declarations. The earlier baseline caught duplicate route declarations. Default Turbopack production build was not rerun.
- Fluid UI adds a safe-area floating mobile Dock, glass navigation, and a pinned React Bits Folder Float for owner-scoped Library and circle previews. Existing drag targets and mobile More navigation are retained.
- Migration 031 moves staff operations to live-session RBAC. Independent publication, audits, origin checks, and personal-account MFA remain. [ADR 0012](docs/adr/0012-staff-session-rbac.md)
- 5C.2 introduces transactional identity snapshots, searchable previous identities, and editable observations with optional dates and saved links through migration 032.
- 5C.3 adds Mutuals metrics, grid/list preference, filters, sorting, quick add, and contact section navigation.
- 5C.4 adds archiving, one-time private reminders, and validated JSON preview/import/export through migration 033. 5C.5 adds a bounded private My Orbit graph and accessible list. [ADR 0013](docs/adr/0013-mutuals-memory-and-orbit.md)
- Verified lint, strict TypeScript, dependency compatibility, and all 153 unit tests. Across final database runs, 64 isolated tests passed, with the two failing suites rerun after updating their circle-import and sitemap assertions.
- Working database read-only check found migration 030 and Gintama revision 4 published with five approved links. EverythingMoe has no proposal yet. Run `npm run db:migrate` to apply 031–033 yourself. No working data was changed.
- Owner QA: verify direct staff access and independent publication, mobile Dock and folder previews, identity history and due reminders, JSON preview and re-import, and Orbit graph/list isolation with two accounts.

## 5C.1 Mutuals Foundation

**Implemented. Production build blocked. Owner QA pending.**

- Dev refresh follow-up: limited Tailwind scanning to `src` and disabled development-only browser console forwarding. The repeated idle HMR log activity stopped after the dev server restarted. Direct CSS compilation passed, and `/discover/submit` plus all 18 referenced local JavaScript files returned HTTP 200. Existing tabs may need one hard reload.

- Mutuals is available from Library. Quick Add, edit, search, favorites, multiple account references, personal tags and circles, and private Fandom, Creator and Library links use existing shared controls.
- Migration 030 adds stable contacts, forced owner-scoped RLS, and composite ownership constraints for private associations. Account archive includes Mutuals. Account deletion cascades private Mutuals data. Public withdrawals keep contacts and hide unavailable reference details.
- Lint and strict TypeScript passed. All 149 unit tests passed, including contrast and handbook references. Dependency compatibility passed. All 34 isolated PostgreSQL tests passed (fandom, creator, import and Mutuals 8, auth and migration 9, release 12, Library 5). The disposable cluster stopped.
- Direct PostCSS and Tailwind compilation passed. Turbopack stopped because its CSS worker exited before connecting, including outside the sandbox. npm consumed the attempted `--webpack` flag in PowerShell, so the direct Webpack command was used. Webpack stopped with `EPERM` while creating generated account route types in `.next/types`. A successful production build remains pending.
- Owner QA: follow the [import runbook](docs/content-import.md), then start with `npm run dev`. Review `/mutuals` with two accounts, including attachment removal, private search, and account export. [ADR 0011](docs/adr/0011-fandom-import-and-mutuals-ownership.md) records the data boundaries.

## 5B.3 Initial fandom content and importer

- Follow-up: validated two manifests and applied the first to the working database. Five resource proposals, five directory categories, and two fandom tags were created. Gintama draft revision 3 was preserved. EverythingMoe is pending the next submission window. Publication and fandom associations still require review.

**Implemented and verified on disposable PostgreSQL. Working import pending owner-run migrations.**

- The validated Gintama manifest includes 14 fandom categories, 25 canonical tags, 16 tag aliases, one directory category, four resource proposals, two Archive drafts, and one official-channel Creator draft. Unsupported source candidates are recorded in the runbook. Drafts and associations retain independent approval.
- Working database read-only inspection found migration 025 and the existing `gintama` draft at revision 2. No working records or schema changed. Run the [PowerShell sequence](docs/content-import.md) to apply migrations, inspect the plan, then import with fresh TOTP. The importer preserves the existing revision and asks for follow-up after dependent publications.
- Manifest validation and the isolated seven-test Part B gate passed. The suite exercised planning, rerun, conflict rollback and draft preservation.

## 5B.2 Fandom appearance and management

**Implemented and technically verified. Owner QA pending.**

- The Appearance Studio uses local artwork, swatches, a searchable icon picker, Unicode monograms, and independent light and dark previews. Unicode display labels and aliases use NFC and permanent slugs remain ASCII. Published resource and Archive search replaces slug-only association entry. Creator associations continue through Creator management.
- Targeted lint, typecheck, 10 appearance and contrast tests, and six disposable PostgreSQL tests passed at the Part A gate. Owner QA: preview both themes, search by an original-script tag or alias, and propose an eligible spoiler-marked association.

## 5B.1 Fandom management corrections

**Implemented and technically verified. PENDING OWNER QA.**

- Read-only local inspection found migration 023 applied and no Gintama row by name or slug. The original submission did not persist. Its exact rejection reason could not be recovered because the prior action gave generic feedback and discarded the form values.
- Migration 024 adds an authorized staff listing with matching counts and search, state, and category filters. Creation and taxonomy have dedicated views. Draft forms retain inputs on errors and protected previews reuse public artwork. The public 404, fresh TOTP, and independent publication remain enforced. Local development uses a second authorized reviewer account.

## 5C Creator Directory

**Implemented and technically verified. PENDING OWNER QA.**

- Migration 025 adds stable creator identities, revisions, manually recorded public accounts, evidence, and typed fandom, resource, and Archive associations. Public discovery, metadata, and sitemap follow publication. Linked records disappear when withdrawn.
- `/creators` has search, filters, compact and visual layouts, and a recent view. Profiles show citations and local artwork, with existing Library and Suggestions flows. Fandoms have a working Creators view. `/admin/creators` has staff search, draft editing, preview, and independent approval.
- Lint, typecheck, the unit suite (143 tests), dependency compatibility, and the single production build passed. All 32 isolated PostgreSQL tests passed (fandom and creator 5, auth 9, release 12, directory 6). The disposable cluster stopped. The working database was inspected read-only.
- Run `npm run db:migrate` with the existing local migration configuration, then `npm run dev`. Verify Gintama draft creation and preview, independent creator publication, public search and Fandom links, and withdrawal. See the in-app Creators handbook and [ADR 0010](docs/adr/0010-creator-directory.md).

## 5B Tumblr-inspired fandom experience

**Implemented and technically verified. PENDING OWNER QA.**

- Explore and private Following use visual fandom cards, reading-order masonry, mobile filters, and publication timestamps for Recent. Category, search, and tag filters compose in the URL.
- Community hubs have Overview, Explore, Resources, and Archive views. The bounded mixed feed uses existing evidence, recorded counts, and resource actions. Spoiler previews are retrieved only after Reveal and hidden again on demand.
- Migration `023_fandom_experience.sql` adds revisioned accent, banner, icon, and pattern presets. The staff editor previews them before the existing independent publication step. Existing Magic Bento, Spotlight Card, Dot Pattern, Border Beam, and Radix Dialog are reused. Uploads and editorial featured rankings remain deferred.
- Owner setup with existing `.env.migrate.local`: `npm run db:migrate`, then `npm run dev`.
- Lint, strict TypeScript, 141 unit tests including theme contrast and handbook references, pinned package compatibility, and one final production build passed. All 31 isolated PostgreSQL tests passed (fandom 4, auth 9, release 12, directory 6). The disposable cluster stopped. The working database was untouched.
- Owner QA: combine search, category and tag on `/fandoms`; check Following with two accounts; use the community tabs and reveal/hide a spoiler; preview a preset in `/admin/fandoms` and verify that the public artwork changes only after independent publication. Check keyboard order, the mobile filter sheet, and both themes.

## 5A Fandom and Community Foundation

**Implemented, technically verified, and owner-accepted.**

- Migration `022_fandom_foundation.sql` adds versioned fandoms, categories, tags, reserved search aliases, typed resource and Archive associations, scoped moderators, and private follows. Canonical slugs are stable. Fresh TOTP is required for staff writes. A different owner or admin publishes each revision. Scoped moderators work through Account and receive no platform role. [ADR 0009](docs/adr/0009-fandom-publication-and-scope.md)
- `/fandoms` supports published search, category filters, and a basic public detail page. Approved links appear on both sides of an association and disappear when either record is withdrawn. Marked links use spoiler disclosures. Follows are owner-scoped, included in account export, and erased on deletion. Following creates no alerts.
- `/admin/fandoms` handles drafts, taxonomy, moderation assignments, and audited publication and association changes. `/docs/fandoms` explains the flows. Existing Spotlight Card and Dot Pattern provide local artwork. No new dependencies or configuration. User-uploaded media and the richer 5B experience are deferred. The 4.5E identity and Archive data decisions below remain deferred.
- `npm run lint`, `npm run typecheck`, and `npm test` passed (138 tests, including handbook references, theme contrast, and fetch/SSRF). Package compatibility and one final `npm run build` passed. Fifty-one isolated PostgreSQL tests passed across fandom (4), authentication (9), directory (6), Library (5), organization (11), contributors (4), and release (12). They covered publication, sitemap and metadata visibility, permissions, typed associations, concurrency, follow isolation, export, and deletion. Temporary databases were stopped. The working database was untouched.

## Phase 4.5 — Owner-accepted

**4.5E Archive visuals, mobile experience, and final hardening passed owner review.**

- Archive has an editorial masthead, search and entry-type filters, a module grid, and related published entries. Evidence keeps its citation destinations and expands in place. Origin labels and dated timelines preserve editorial uncertainty and stored precision.
- Insane Ratios compares approved recorded likes and shows the multiplier and absolute difference when available. Hall of Fame highlights its first three ranks and uses existing NetLore vote scores. Rewind groups the displayed page by month or year-only precision. Graveyard presents editorial source removal with its original citation link.
- Hardened mobile sheet insets, fixed-navigation clearance, calendar overflow, and vote feedback. The Archive uses the existing Magic Bento, Dot Pattern, Disclosure, and Timeline. No migrations, packages, configuration, or ADR changes. Updated the handbook, [UI specification](docs/UI_EXPERIENCE_V3.md), and [component registry](docs/THIRD_PARTY_COMPONENTS.md).
- `npm run lint`, `npm run typecheck`, and `npm test` passed (135 tests, including handbook links, shared UI, and fetch/SSRF). All 13 targeted Archive and ranking tests passed again after the TypeScript target fix. Twenty Archive contrast pairs passed across both themes. Package compatibility passed. The single final `npm run build` passed.
- Isolated PostgreSQL suites passed (46 tests across auth, Library, organization, editorial, contributors, and release). They covered publication and withdrawal, search visibility, reference and ratio permissions, voting, and Library ownership. Both temporary clusters stopped. The working database was untouched.
- The public projection provides the current revision. Public bylines, revision history, ranking dates and region filters, and service-successor or discontinuation records require separate published data. Votes remain on eligible notable posts. Custom usernames are deferred.

## 4.5D Profiles, Account, Documentation, and Admin

**Implemented, technically verified, and owner-accepted.**

- Public profiles show local banners, initials, chosen usernames, published credit counts, timelines, and a 12/26/52-week UTC calendar with a text view. Public credit visibility and profile addresses retain their existing rules. Account groups profile, appearance, email, security, data, contributions, and notifications in a compact settings workspace.
- The handbook retains exact anchors and contextual links. Module artwork, interactive workflows, and Library membership comparisons explain existing behavior. Staff retains role- and MFA-gated navigation and review actions. Operations shows the current queue snapshot and recorded job activity. Staff resource pages chart the latest recorded checks for the selected revision.
- Integrated Magic UI Border Beam and reused React Bits Stepper, Dot Pattern, Timeline, and Radix navigation patterns. No schema, dependency, configuration, or ADR changes. Handle editing and site-wide availability history remain outside this checkpoint. [Component registry](docs/THIRD_PARTY_COMPONENTS.md) · [UI specification](docs/UI_EXPERIENCE_V3.md)
- `npm run lint`, `npm run typecheck`, and `npm test` passed (134 tests across 24 files, including handbook references, shared styles, and security coverage). `npm ls --depth=0` found the pinned dependencies and listed two pre-existing extraneous optional packages. Both themes passed 22 focused contrast pairs. One `npm run build` passed.
- Isolated PostgreSQL checks passed for auth (9), editorial (5), contributors (4), release (12), and worker (11). The disposable test clusters stopped. The working database was untouched.

### 4.5C.1 follow-up — Library removal and hover feedback

**Owner-accepted.**
- Removing a bookmark from a collection detaches only that membership. Add preserves all memberships, Move replaces the source, and Delete bookmark everywhere shows the affected collection count before confirmation. Single and bulk operations use the same owner-scoped, atomic checks. All 16 isolated Library and organization tests passed.
- Scoped hover rules now use surface, border, or accent feedback. Prose underlines, citations, focus rings, and active navigation indicators remain. The original hierarchy, drag-and-drop targets, resize separator, and destination picker remain available.

## Earlier Phase 4.5 checkpoints

- **4.5C.1 Library hierarchy.** Implemented and technically verified, with owner interaction QA pending. Folder nesting, sibling ordering, and drag-and-drop reuse existing invariants. Lint, TypeScript, 130 unit and render tests, 28 isolated PostgreSQL tests, and one build passed. The final insertion animation passed a separate CSS compile.
- **4.5C Personal workspaces.** Library layouts, folder previews, workflows, and Tools hub. Lint, TypeScript, 125 unit tests, 36 isolated PostgreSQL tests, and one build passed. Owner review led to 4.5C.1.
- **4.5B Homepage, navigation, and Discover.** Owner reviewed. Lint, TypeScript, 125 unit tests, 37 isolated PostgreSQL tests, and one build passed.
- **4.5A Visual foundation.** Owner reviewed. Obsidian Dark, Porcelain Light, local fonts, and shared component source integrations. Lint, TypeScript, 125 unit tests, 32 isolated PostgreSQL tests, and one build passed. The dev import fix passed 16 targeted tests.

## Phase 4 checkpoints

- **4F Archive Integration.** Owner-accepted. Separate Directory and Archive search, shared Archive navigation, public search indexing controls, and private Library quick save. Withdrawal removes public results and preserves existing private bookmarks. Lint, TypeScript, 125 unit tests, 63 isolated PostgreSQL tests, and one build passed.
- **4E Internet Rewind and Graveyard.** Owner-accepted before 4F. Migration 021 exposes current published events and removed sources to the runtime role. Rewind preserves partial dates, year filtering, and pagination. Graveyard links to the original citation. Lint, TypeScript, 124 unit tests, 32 isolated PostgreSQL tests, and one build passed.
- **4A Editorial archive foundation.** Migration 018 adds revision-scoped archive entries, evidence, events and origin claims, with fresh-TOTP independent publication and owner/admin withdrawal. Lint, TypeScript, 112 unit tests, 28 PostgreSQL tests, and one build passed. Owner QA remains pending for draft visibility, publication, and withdrawal.
- **4B Trends and meme origins.** The archive foundation supports trend and meme entries, cited origins, explicit uncertainty, and partial dates. The bundled work also added migration 019 for ratio observations and private, revision-scoped notable-post votes. Lint, TypeScript, 115 unit tests, 30 PostgreSQL tests, and one build passed. The handbook explains evidence, staff review, and vote scope.
- **4C Insane Ratios.** Migration 020 adds audited count withdrawal, rejects future UTC dates and fragment-only duplicate links, and requires an independent review to republish counts. Lint, TypeScript, 115 unit tests, and 30 PostgreSQL tests passed. Owner QA remains pending for count permissions, zero and unknown counts, and withdrawal.
- **4D Hall of Fame and editorial charts.** `/culture/hall-of-fame` presents Top 10/20 NetLore scores and their distribution. The old notable-post route redirects and retains Top 20. Lint, TypeScript, 121 unit tests, 30 PostgreSQL tests, and one build passed. Owner QA remains pending for the redirect, chart labels, and ranking updates.

## Phase 3 — 3G Integration and hardening

**Implemented and technically verified. PENDING OWNER QA. Live Linux isolation and public release remain gated.**

- Migration `017_inspection_provenance.sql` records each observed redirect destination's exact revision and approval in a private table. Published reports require those approvals to remain current. Existing multi-hop reports without this record are withheld until refreshed. Initial availability observations and notification behavior are preserved.
- The worker verifies the returned URL against the isolated fetch service's fingerprint before opening the next hop. Public database reads project only report fields and omit destination approval records.
- TOTP-gated **Admin → Operations** shows the network tools gate separately from isolated fetch readiness. No dependencies or ADRs were added.
- Verification passed: `npm run lint`, `npm run typecheck`, `npm test` (110 tests, including 45 fetch/SSRF cases), `npm run fetch:build`, and one `npm run build`. The compiled fetch service refused Windows startup with exit 1.
- PostgreSQL verification: 57 tests across nine isolated databases: worker 11, auth 9, Library 5, organize 7, transfer 4, directory 6, editorial 5, contributors 4, release 6. The disposable cluster was stopped. The working database was left untouched.
- **NOT RUN:** live Linux network-layer denial and upstream checks. This machine had no installed WSL distribution or Docker command. Keep `NETLORE_NETWORK_TOOLS_ENABLED=0` until the [Linux gate](docs/fetch-isolation.md) passes.
- Local rollout: stop the existing worker, run `npm run db:migrate` and `npm run worker:grant`, then run `npm run worker:run` and `npm run dev` in separate PowerShell terminals.

### Pending owner QA

1. With the network tools flag off, **Admin → Operations** shows Network tools as Disabled. The configured worker can still report a heartbeat and complete maintenance jobs. An editor cannot open Operations.
2. Under **Tools**, network lookups show the unavailable state on Windows. Run URL Cleaner and verify the local result still works.
3. On verified Linux, enable the flag in the web and worker environments. Request a staff recheck on an approved fixture, then verify status, redirect hosts and metadata from its slug.
4. Withdraw a redirect destination's approval. That report should disappear while the source's availability history keeps the initial HTTP response.

The Phase 3 live fetch and public release gates continue to apply to subsequent checkpoints.

## Earlier Phase 3 checkpoints

- **3A Fetch isolation.** Authenticated Unix IPC, DNS pinning, limits, a default-deny IPv4 reference firewall, and a Linux namespace gate. The live firewall, approved DNS, and denial of private paths still need deployment evidence. [Runbook](docs/fetch-isolation.md). ADR 0006 records the boundary.
- **3B Worker queue.** Migration 012 adds queue, recurring maintenance, leased claims, retries, and measured heartbeats. Migration 012 and grants were previously applied to the local database and a worker was started. Later status and local rollout are owner checks. [Worker setup](docs/background-worker.md).
- **3C Resource monitoring.** Migration 013 adds revision approvals and real status history. Lasting status takes three matching observations over at least 24 hours. TOTP-gated rechecks share a host cooldown. Live checks depend on 3A. [Monitoring setup](docs/resource-monitoring.md).
- **3D Watchlists and notifications.** Migration 014 adds owner-scoped watchlists and transactional, deduplicated availability alerts, with forced RLS and account export/deletion coverage. Owner QA with two accounts remains pending. See ADR 0008.
- **3E Staff operations.** Migration 015 adds measured queue and service state and audited dead-job retry with fresh TOTP, approval and cooldown checks. External uptime and persistent incident history remain pending. Automated retention awaits the release policy review. Appeal decision alerts and live inbox delivery remain a separate follow-up.
- **3F Network tools.** Migration 016 publishes status, redirect and metadata views of recent approved worker observations. Anonymous lookups use published slugs and store no visitor inputs. Archive lookup is a plain Internet Archive link. Owner QA and live checks remain pending.

## Checkpoints 0A–2C

Owner manual review complete. The development-only styleguide still has no navigation entry point.

- 0A–0D established the app shell, authentication and account isolation, staff MFA, role changes, audit events, and authenticator QR setup.
- 1A–1C added private bookmarks, nested collections, owner-scoped search and bulk actions, import/export, and four local tools. The 5,000-row JSON round trip passed.
- 2A–2C added the published directory, independent review and revert, private reports, voting, contributor workflows, and two calculators. The owner published the four starter entries.

## 2D Public release gate

**Technically verified locally. PENDING OWNER QA. PUBLIC RELEASE BLOCKED.**

- Migration 011 added session-bound email verification, recovery budgets, MFA-gated account archive and deletion, independent takedowns and appeals, and the final-owner guard. Prototype legal notices are for local evaluation.
- PostgreSQL regressions, a synthetic deletion-ledger clone rehearsal, lint, TypeScript, unit tests, and the build passed. Logical `pg_dump` and `pg_restore` were not run because matching clients were unavailable.
- Owner QA: check verification and password reset with a loopback inbox, archive and deletion with a disposable account, and hide/appeal/restore with independent staff.
- Public launch needs owner approval of hosting, budget, legal notices, rights contact, retention, actual SMTP delivery, encrypted backups, external alerting, and an export procedure for accounts over the local cap. [Release runbook](docs/release-gate.md).

## Phase 2.5 and 2.6 presentation

- **2.5 R0–R9.** Shared tokens, responsive navigation and quick save, handbook, directory and Library layouts, tools, account and staff controls. R0–R8 owner review complete. R9 technical checks passed. Browser axe remains pending. [R0 audit](docs/ui-evidence/R0-audit.md).
- **V2-A.** Richer light/dark surfaces, semantic states, shared motion, status cards, responsive site shell and local Newsreader headings.
- **V2-B.** Searchable handbook, responsive contents and reading progress, shareable anchors and contextual help. Restart and dev cache recovery resolved the previously reported stale handbook CSS import.
- **V2-C.** Staff workspace with role-scoped navigation, split review views, confirmation UI, and an expandable audit timeline.
- **V2-D.** Published Home and Discover cards, resource evidence, Library drafts and responsive workspace, contributor profiles and six local tool layouts.
- **V2-E.** Keyboard shortcuts, focus and forced-colors support, reduced motion, narrower staff and resource records, and accessible field feedback.
- **Branding.** The NetLore monogram is shared by public and staff headers and favicon. Keep keyboard and responsive checks on the owner checklist. Handle URL changes require an owner decision. Carry linked-card focus, resource action rails and restrained icon accents into applicable work.
- V2 and branding technical checks passed. Owner review remains pending for responsive navigation, handbook anchors, Library drafts, MFA, staff review interactions and theme/accessibility checks. [Existing presentation baseline](docs/UI_REHAUL_V2.md).
