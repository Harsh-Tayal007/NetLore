# NetLore — project checkpoint and restart handoff

**Snapshot: 18 December 2026 (IST). Development paused by owner.**  
Release: `1.0.0-rc.1` · [Implementation baseline `b8717e2`](https://github.com/Harsh-Tayal007/NetLore/commit/b8717e227170fd89585a305dc35ea00d411aea1c) · [Passing hosted CI](https://github.com/Harsh-Tayal007/NetLore/actions/runs/49122506763).

This is the quick source of truth for a new ChatGPT/Codex conversation. [WORK_STATUS.md](../WORK_STATUS.md) is the current operational summary; [IMPLEMENTATION_PLAN.md](../IMPLEMENTATION_PLAN.md) defines the scope; [AGENTS.md](../AGENTS.md) defines engineering and QA rules. Older progress is preserved in the [full historical work log at the implementation baseline](https://github.com/Harsh-Tayal007/NetLore/blob/b8717e227170fd89585a305dc35ea00d411aea1c/WORK_STATUS.md). Do not treat older pending editorial counts or local-only deployment notes as current.

**Legend:** [x] implemented / recorded complete for the named scope; [ ] remaining, deferred, or not verified. Implementation does not mean every owner/device or release test passed.

## 1. Implementation checklist

### Phase 0–2 — foundation, Library, directory
- [x] 0A Bootstrap, pinned stack, local setup, Git and documentation.
- [x] 0B Design tokens, fonts, themes, responsive shell and reusable controls.
- [x] 0C PostgreSQL migrations, Better Auth profiles, sessions and local sign-in.
- [x] 0D Database-backed RBAC, Owner bootstrap, admin, audit and health.
- [x] 1A Owner-scoped private Library, Inbox, save/edit/delete, canonical URL validation.
- [x] 1B Nested collections, tags, notes, search and bulk actions.
- [x] 1C Import preview/commit, export and browser-local utilities.
- [x] 2A Published directory, taxonomy, details, alternatives, claims and search.
- [x] 2B Versioned submissions, review, voting, reporting and withdrawal.
- [x] 2C Contributors, applications, credits and public profiles.
- [x] 2D Release-gate procedures, rate bounds, rights/export/deletion, backup tooling (approval gates remain below).
- [x] 2.5–2.6 Presentation, navigation and brand refinement.

### Phase 3 — jobs and operations
- [x] 3A Isolated fetch service and SSRF guard implementation; **not enabled on the deployed free stack**.
- [x] 3B PostgreSQL queue, leases, retry and heartbeat.
- [x] 3C Resource observations and availability history.
- [x] 3D Private watchlists and notifications.
- [x] 3E Operations dashboard and audited retry controls.
- [x] 3F Network utilities, gated behind isolated checker.
- [x] 3G Integration and hardening.
- [ ] Hosted isolated-fetch / egress rehearsal, real monitoring workload and external alerts. Do not turn those features on simply because code exists.

### Phase 4–4.5 — internet culture and visual foundation
- [x] 4A Archive entries, revisions, evidence and publication.
- [x] 4B Trends and meme origins with cited evidence and uncertainty.
- [x] 4C Insane Ratios based on reviewed evidence, not claimed live X analytics.
- [x] 4D Hall of Fame / NetLore editorial ranking, not global X rankings.
- [x] 4E Rewind and Graveyard with honest date precision and reviewed removal statuses.
- [x] 4F Archive integration and published cross-links.
- [x] 4.5A Visual foundation and third-party component wrappers.
- [x] 4.5B Home, navigation and Discover.
- [x] 4.5C Library, workspace and tools.
- [x] 4.5C.1 Collection hierarchy, drag and drop, Move to, correct membership removal.
- [x] 4.5D Profiles, account, handbook and admin.
- [x] 4.5E Archive visuals, responsive layout and owner-accepted phase baseline.

### Phase 5 — communities and personal memory
- [x] 5A Fandom foundation, private following, scoped moderation and published associations.
- [x] 5B Fandom discovery and visual community hubs.
- [x] 5B.1 Staff draft search, preview and validation fixes.
- [x] 5B.2 Appearance Studio, Unicode tags/aliases and searchable record pickers.
- [x] 5B.3 Gintama and initial content manifest workflow.
- [x] 5C Creator directory.
- [x] 5C.1 Mutuals foundation, owner-only contacts, circles, tags and account links.
- [x] 5C.2 Identity Memory, previous handles and visual timeline.
- [x] 5C.3 Mutuals workspace and integration.
- [x] 5C.4 Reminders, import/export, privacy and lifecycle.
- [x] 5C.5 My Orbit private relationship graph and accessible list.
- [x] 5D Visual Starter Packs.
- [x] 5E Community moderation, evidence and protected appeals.
- [x] 5F Community cross-link integration.
- [x] Fluid UI and staff-session policy follow-up; no repetitive separate staff TOTP prompt, but sensitive account controls remain.

### Phase 6 — integration and utilities
- [x] 6A Chromium extension implemented, revocable Library-only credentials; **hosted access stays disabled pending review**.
- [x] 6B PWA, installability and generic offline fallback.
- [x] 6C Global/public search and private workspace search.
- [x] 6D Public knowledge graph, separate from private My Orbit.
- [x] 6E Public and opt-in personalized recommendations.
- [x] 6F Lost & Found, evidence-backed matches and review.
- [x] 6G Sharing, PNGs, canonical links, revocable unlisted collection/bookmark snapshots (Sharing V2).
- [x] 6H Browser-local utilities, including QR, UTM, URL editing, export, encoding, comparison and X URL timestamp conversion.

### Phase 7 and post-RC work
- [x] 7A Source-level security and deployment configuration hardening.
- [x] 7B Backup tooling and isolated native restore/deletion replay tests; target recovery remains open.
- [x] 7C Bounded fetching/rendering and performance groundwork; real device/load measurements remain.
- [x] 7D Policy drafts and third-party notices; legal approval remains.
- [x] 7E Published-only sitemap and canonicals.
- [x] 7F Deployment configurations, production build and CI.
- [x] Admin Experience V2 / Content Studio, Trusted routine publishing, protected review exceptions, import/review/dependency batches and responsive React Bits Stepper.
- [x] R18–R25 and final polish: supplied logo, glass theme, uniform card glows, centered header, desktop hover menus, mobile five-action bar, original desktop Folder and drag/drop, reduced glass preference, compact share controls.
- [x] Local startup orchestration, migration/grant guards, cache cleanup commands, singleton worker and stale/clean heartbeat detection.
- [x] GitHub private repository and hosted CI configured.
- [x] Vercel + Neon implementation, scheduled maintenance migration 050.
- [x] Hosted catalog synchronized (see below).
- [x] Owner-authorized public production web visibility: Standard Protection saved and live homepage loaded; Library still requires sign-in; worker protection unchanged.
- [ ] 7G Final owner QA and full release verification. Public web access is live, but do not claim all launch gates have passed.

## 2. Deployment architecture and verified state

| Component | Current state / operating constraint |
| --- | --- |
| Frontend + backend | Existing Next.js full-stack web deployment: Vercel `netlore-private-web`, Ready, [public canonical production domain](https://netlore-private-web.vercel.app/). Standard Protection (previews protected). Keep canonical auth origin stable. |
| Database | Neon project `netlore`, Singapore, branch `production`, database `netlore`, PostgreSQL 18.7. Live SQL read verified. |
| Database version | 50 migration rows, from `001_better_auth.sql` through `050_scheduled_worker.sql`. Count/endpoints verified, not a fresh independent comparison of every checksum. |
| Worker | Separate Vercel `netlore-private-jobs` project, Ready, All Deployments protection unchanged. Database status reports successful completion on 18 Dec at 05:12:15 UTC (10:42:15 IST), no failure, not running. Hourly ticks, bounded claims, no external fetch. |
| Roles | `netlore_migrator` owns the database; restricted runtime uses pooled connection, worker uses direct connection, operator migrations use direct connection. Worker can execute scheduler start but cannot claim monitor jobs or read bookmarks. Runtime cannot use jobs schema; bookmark forced RLS enabled. |
| Git | Private `Harsh-Tayal007/NetLore`, `main`, implementation baseline `b8717e2`; hosted Actions succeeded. Keep repository private unless owner separately authorizes source release and licensing. |
| Budget | Owner's ceiling ₹0/month. Vercel Hobby + Neon Free + included Vercel subdomain are the approved deployment design; check live plan/usage before any further deploy. No paid add-ons, custom domain purchases or upgrades. Free quotas can suspend service. |

On 18 December the signed-in Vercel Hobby dashboard confirmed both project names and Ready production deployments created 14 December, using CLI deployment (Git repo not connected). The web project's canonical domain is `https://netlore-private-web.vercel.app/`. Exact deployed source SHA and environment flags were not independently confirmed. After explicit owner confirmation, changed only the web project's Vercel Authentication from All Deployments to Standard Protection, confirmed success, opened the live homepage and verified that signed-out Library redirected to `/login`. Worker All Deployments protection independently confirmed. No backend schema, secrets, data, project names or hosting plan altered; no new deployment performed. The previous docs commit [5001543](https://github.com/Harsh-Tayal007/NetLore/commit/5001543cdbe08a0f80ac4c8ee59e1e0ac8d57562) passed [CI](https://github.com/Harsh-Tayal007/NetLore/actions/runs/50234675451).

For public-facing catalog access (now applied): use **Vercel → web project only → Settings → Deployment Protection → Vercel Authentication → Standard Protection → Save**. This is intended to make the stable production domain public while protecting generated deployment and preview URLs. Do not disable protection on the worker project or expose an invocation endpoint. See [Vercel's official protection guide](https://vercel.com/docs/deployment-protection) and [free production protection announcement](https://vercel.com/changelog/protect-production-deployments-for-free-on-every-plan). If the owner needs to re-private the website, set web Vercel Authentication back to All Deployments and save; the jobs project should remain unchanged. Continue reviewing release gates and production flags, role isolation, health and rollback. Registration, SMTP, extension access and network tools remain gated until separately verified. No migration or database password change is required merely to change visibility. [Free staging runbook](free-staging.md) is the original provisioning procedure, not an instruction to recreate the existing environment.

## 3. Editorial catalog

Read-only Neon counts on 18 December:

| Published module | Count |
| --- | ---: |
| Resources | 113 |
| Fandoms | 20 |
| Archive | 30 |
| Creators | 50 |
| Starter Packs | 15 |
| **Total** | **228** |
| Lost & Found | 0 |

- [x] Hosted catalog counts match the owner's reported local catalog totals.
- [x] 25 published Fandom resource associations and 86 Starter Pack items independently counted on Neon.
- [x] Owner's prior synchronization report additionally records exact catalog SHA-256 equality, 13 Resource alternatives, 26 tags, zero pending Resource approvals or Fandom associations, and private data untouched. These additional claims are retained as reported evidence (not independently recomputed here).
- [x] No further initial editorial action required. Do not re-import, duplicate, publish filler or overwrite existing records. Lost & Found and Insane Ratios require genuine evidence.

## 4. Remaining release / maintenance checklist

- [x] Confirm web/worker project names, web production domain, Hobby billing plan and worker All Deployments protection.
- [x] Public web visibility: owner confirmed, web-only Standard Protection saved, canonical homepage loads and signed-out Library redirects to login. Keep Git and worker private. Preview protection is confirmed by configuration, not a separate anonymous preview request.
- [ ] Confirm deployed source SHA and Production-only env configuration, separately test anonymous staff-route denial and private workspace authorization beyond the Library smoke test, and approve applicable legal/contact/security gates.
- [ ] Verify target HTTPS, live/ready health, login/logout, closed public registration, denied unauthorized writes, database role revocation, separate-account isolation and share revocation; document results.
- [ ] Owner device QA: 320–430px Android and desktop, both themes, hover menus, Dock/More, Folder drag/extract/reinsert, Content Studio Stepper, focus and reduced motion, scroll containers, accessibility.
- [ ] Hosted graph/search, PNG share, PWA offline/logout, import/export and extension activation checks where applicable. Keep hosted extension and fetch disabled until their gates pass.
- [ ] Verify actual deployed environment variables without printing their values; approved contact, policy/legal/licensing and operational ownership.
- [ ] Encrypted off-host backup of deployed database, restricted erasure ledger, separate restore/replay drill, recovery time/point and tested rollback. Never restore local private data into hosted deployment or reset the source.
- [ ] External health/alert rehearsal and periodic quota review. Avoid frequent polling; scheduled worker already exists.
- [ ] Mail delivery, verification and recovery before opening public registration. No paid mail integration without budget approval.
- [ ] Performance and accessibility measurements, actual platform limits and dependency/security review when resuming.
- [ ] Release tag/general availability decision only after owner approves remaining gates. No new features during the pause.

## 5. Deferred ideas (not bugs or missing core implementation)

- [ ] X API-wide charts and region/rank statistics, shadowban checker, live profile analytics and X media downloader: no reliable authorized free data path established. Do not fake or scrape, use paid API or claim global audience coverage.
- [ ] X Wrapped / annual recap explicitly excluded from current scope.
- [ ] Standalone Markdown editor, banner uploads, public ranking additions and other optional expansions require a new approved checkpoint.
- [ ] New content only through existing editorial policy and evidence; do not create empty filler records.

## 6. Resume from a new chat

Open the GitHub repo or existing local checkout. Read this document, [AGENTS.md](../AGENTS.md), [WORK_STATUS.md](../WORK_STATUS.md), and only the relevant plan sections. Pull current main without overwriting uncommitted changes. Inspect actual local and hosted status before making changes. Preserve working data and use disposable tests. No secrets in chat/Git; do not paste DB URLs or auth tokens.

Windows local startup:
```powershell
git status
git pull --ff-only
npm ci
npm run dev:all
npm run dev:status
```
Use `npm run setup:local` on a new checkout; follow [local-development.md](local-development.md). `npm run dev:all` manages startup checks and the worker; schema upgrades use verified-backup/migration guards. Do not run repeated manual migrations for ordinary starts or point the local startup at Neon. For docs-only changes no new migration is needed. To upgrade hosted schema, follow the operator direct-connection process and refresh worker grants before deploying compatible web and jobs.

**Copy-paste prompt for a new chat:**
> Continue my existing NetLore repository Harsh-Tayal007/NetLore, branch main. Read docs/PROJECT_HANDOFF.md, WORK_STATUS.md and AGENTS.md first; inspect actual git and deployment state. The project is paused at the deployed release candidate, with 228 public catalog records and Neon migration 050. Do not start new features or redo finished milestones. Ask which remaining checkpoint I want, and only implement it. Preserve the ₹0 budget, private data, restricted roles, existing UI and stable URLs. No screenshots or unnecessary repetitive tests; run relevant essential checks and record evidence. Keep public registration/fetch/extension gated. Update the concise handoff and status after authorized work, and commit/push only when asked.

**Next checkpoint: owner-approved release QA and operations (not new feature development). Public website access is complete.** If nothing further is authorized, leave the project paused.
