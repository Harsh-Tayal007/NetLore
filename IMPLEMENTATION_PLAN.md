# NetLore — Final implementation specification v1.0
**Established:** 2 December 2026 | **Status:** local development by authorized checkpoint. Public launch requires the release gates below.

## 0. Source of truth and decisions
This document supersedes NetLore Architecture & Implementation v0.2 for implementation. It reconciles the independent Architecture Review v0.2 (23 pages, particularly pp. 4–8, 9–17, 19–23) and UI Plan (13 pages, particularly pp. 3–12) with the owner's latest instructions: no paid APIs, incremental releases, manual visual QA, low-token Codex workflow. The earlier documents are background, not parallel requirements. This is a design specification, not executable migrations or proof of a working system.

The expanded roadmap below incorporates Phase 4.5, Mutuals, My Orbit, Advanced Discovery, and Production Readiness. Check [WORK_STATUS.md](WORK_STATUS.md) for implementation and acceptance status. The owner must explicitly confirm 4E manual review before 4F. Complete 4F before 4.5A, and complete Phase 4.5 with owner visual acceptance before Phase 5.

| Decision | Resolution |
|---|---|
| D1–D3 X cost, charts, media | No X API, scraper, proxy, embeds, hydration or media downloads in current scope. Manual source URLs, original editorial summaries and user-entered ratio observations only. Optional editorial Top 10/20 rankings by NetLore votes; never claim X-wide rankings or audience geography. |
| D4 Fandoms and Mutuals | Phase 5 adds editorial community hubs and a separate owner-scoped Mutuals workspace after Phase 4.5. |
| D5 Tools | 9 independent tools plus conditional Wayback lookup (10 total); no paid integrations. |
| D6 Contributors | Owner plus invited trusted editors; no self-review. Public applications only after review capacity is demonstrated. |
| D7 Stack | Next.js App Router, TypeScript, Tailwind, PostgreSQL, Better Auth, Kysely/pg with SQL-first migrations, Zod, Radix primitives, Vitest. No ORM schema duplication, Redis or external search. |
| D8 Legal | Local prototype allowed. Before public submissions, review privacy/terms, rights and takedowns, retention, jurisdiction and deletion policy. No legal compliance claim. |
| D9 Budget | Local development, zero metered API spend. No purchases, cloud deployments, paid hosting or subscription setup without approval. Public hosting costs are not guaranteed zero. |
| D10 Brand | NetLore working name; clearance before commercial/public launch. |
| D11 Collections | Private only in Phase 1. Unlisted opt-in sharing later with explicit field whitelist, revocation and privacy tests. Public collections deferred. |
| D12 Staff | Administrative access uses active sessions and server-side RBAC. Account MFA and recovery remain separate. No persistent tool-input history or encrypted watch targets in MVP. |
| U1–U7 design | Phase 2.6 is the existing baseline through 4F. Use [UI Experience V3](docs/UI_EXPERIENCE_V3.md) for Phase 4.5 and later, preserving the NetLore mark and user appearance preference. |

Engineering deviations from review: private URL registry is owner-scoped and entirely separate from public URLs, not shared globally. Avoid a generic ContentItem supertype in the first two releases; use concrete resource foreign keys and separate archive tables when needed. This removes cross-kind/subtype integrity problems rather than relying on composite-kind FKs alone. SQL-first typed queries chosen instead of Prisma to keep RLS, partial indexes and triggers in one reviewed migration stream. Better Auth supplies the auth schema; app identity references actual auth ID type (do not assume UUID). Do not create future-module tables yet. Staff authorization, isolation and release tests are not optional token-saving cuts.

## 1. Product charter and module boundaries
NetLore is a curated internet index, a private bookmark workspace and eventually an editorial culture archive. X is a source of URLs, not a runtime dependency. Users get useful software after Phase 1. Every phase is independently usable; public release requires operational/legal gates, not just a successful build.

| Module | Responsibilities | Depends on | Phase |
|---|---|---|---|
| Platform | Auth, profile, policy, audit, flags, migrations, basic health | PostgreSQL | 0 |
| Design system | Tokens, shell, navigation, primitive components, states | Platform | 0 |
| Library | Inbox, private bookmarks, collections, tags, notes, search, import/export | Platform | 1 |
| Directory | Public resources, categories, claims, alternatives, search | Platform; reuse URL parser | 2 |
| Editorial workflow | Submissions, revision checks, approval, reports, resource votes and credits | Directory | 2 |
| Contributors | Invites, applications, scoped roles, credits, profile, reputation | Editorial workflow | 2; open applications later |
| Operations | Admin queues, counts, role management, health, worker status, incidents | Each enabled module | 0–3 |
| Monitoring | Isolated fetch, scheduler, health history, watchlists, in-app notices | Directory | 3 |
| Tools | Client utilities and optional isolated network utilities | Library logic; fetch for network tools | 1–3 |
| Archive | Trends, origin claims, evidence, memes, ratios, iconic posts, thread references | Editorial workflow | 4 |
| Fandoms | Tag hubs, creator lists, curated entries, spoiler controls, follows | Archive and Directory | 5 |
| Mutuals and My Orbit | Private contacts, identity history, reminders, and an interactive relationship graph | Account and Phase 5 community foundation | 5C.1–5C.5 |
| Advanced Discovery | Extension, PWA, richer search, public graph, recommendations, Lost & Found, sharing, utilities | Checkpoint authorization and demonstrated demand | 6 |

Dependency order: Platform → Library → Directory/editorial/contributors → Monitoring/ops → Archive → Visual Experience Overhaul → Fandoms and Mutuals → Advanced Discovery → Production Readiness. Client tools can ship independently when their shared logic is ready. Library must function even when workers, directory or external services are down. No paid-provider dependency or stub provider adapter in any phase. Do not import deferred modules into base routes. Hide unavailable routes from navigation and sitemap; direct visits return a genuine 404 or documented disabled response, not fake results.

## 2. Technical foundation
- One Git repository, one npm lockfile, Next.js App Router; TypeScript strict, Tailwind token integration, Zod boundary validation. Choose supported stable releases that work together; inspect Node/npm versions and package engine constraints first. Pin Node and npm versions (prefer a supported LTS); do not install global software or upgrade the owner's machine without approval. Do not blindly copy Prisma or Next.js commands from older guides.
- PostgreSQL (supported local version, preferably 16+); use existing installation or Compose if Docker is available. Bind local DB to loopback, not the LAN. Windows/PowerShell instructions plus optional Linux commands. Docker is optional for phases 0–2; isolated networking is mandatory for phase 3 fetch service.
- Better Auth with its documented PostgreSQL adapter and TOTP plugin; generate matching auth schema for the pinned version, integrate it into the same SQL migration history. Kysely + pg for parameterized app queries; explicit SQL migrations with a single migration runner (e.g. node-pg-migrate with reviewed SQL). No db push, schema auto-sync or production migrations from application startup. Test transaction semantics before depending on them.
- Server components for public reads; client components for interactions only. Thin route handlers/server actions → application service → scoped repository → PostgreSQL. Never expose DB credentials or server-only modules in client bundles. No generic repository factory, event bus framework, dependency injection framework, monorepo build system or microservices beyond necessary fetch isolation.
- Background queue: PostgreSQL job table, worker process separate from web process. No Redis/BullMQ. Implement actual scheduler and handlers Phase 3, not speculative queues in Phase 0. In-process local tools have no API request and no analytics calls.
- Public search uses PostgreSQL full-text search and pg_trgm where useful; private search isolated per owner. No Elasticsearch/Meilisearch/vector DB initially.
- Dev email via local SMTP capture (e.g. Mailpit) if available; never email actual users during development. Configure production SMTP, verification and recovery before opening registration; no paid vendor assumed. In-app notifications first. No cloud storage at launch; profile avatars can use initials until safe upload storage exists.

Suggested directory layout (create folders only when needed):
```
AGENTS.md                       # persistent operating rules
WORK_STATUS.md                  # compact current checkpoint and evidence
README.md                       # setup and commands
.env.example                    # placeholders, no secrets
package.json / package-lock.json
src/app/(public)/                # home, directory, tools, archive when enabled
src/app/(account)/               # library, account, contributor workspace
src/app/admin/                   # separate staff layout
src/app/api/                     # auth, versioned HTTP only where needed, health
src/modules/platform/            # auth, policy, audit, flags, profiles
src/modules/library/             # service, repository, schemas, components
src/modules/directory/           # later
src/modules/editorial/           # later
src/modules/tools/               # shared local functions, later network handlers
src/db/                         # pool, transaction context, typed queries
src/shared/                     # truly shared URL parser, error types, utilities
src/components/ui/               # accessible primitives, not a component dump
src/styles/tokens.css
migrations/                     # ordered, reviewed SQL, auth schema included
worker/                         # Phase 3
fetch-service/                  # Phase 3, no DB credentials
 tests/                         # targeted unit and integration tests
 docs/adr/                      # brief numbered architectural decisions
 docs/manual-qa.md               # owner checklist
```
Environment: DATABASE_URL (runtime limited role), MIGRATION_DATABASE_URL (DDL role, never runtime), TEST_DATABASE_URL (isolated test database), BETTER_AUTH_SECRET, BETTER_AUTH_URL, APP_ORIGIN, SMTP settings (optional local dev), OWNER_BOOTSTRAP_ID only if a one-time CLI needs it. Worker/fetch secrets added only with Phase 3. Validate environment at server start; no secrets in NEXT_PUBLIC variables or logs. Separate dev/test/prod credentials. Git-ignore .env*, except .env.example.

## 3. Database schema — logical and physical contract
Notation: PK, FK, UQ; SQL names snake_case; domain IDs UUID, generated by DB or server; auth-linked IDs use exactly the auth adapter's text/UUID type consistently. All times timestamptz UTC; text states with CHECK; integer counts >=0; money not needed. Required columns NOT NULL unless explicitly optional. Each table below is introduced only in its phase. These are design-level contracts: Codex must produce migrations and tests, not assume this prose is executable SQL.

### Phase 0: identity and operations
| Table | Columns and constraints |
|---|---|
| auth tables | Generated by Better Auth; user, session, account, verification, TOTP/recovery tables as required by installed plugins. |
| app_user | id PK/FK auth user, handle case-insensitive UQ (3–30 ASCII letters/digits/underscore), display_name, bio optional, visibility private default, created_at, updated_at. |
| role_assignment | user_id FK, role CHECK member/editor/moderator/admin/owner; PK(user_id,role). Global roles only initially. Future category/community scope gets concrete FK table. |
| feature_flag | key PK, enabled, updated_by FK optional, updated_at. Only known keys accepted; unsafe feature remains off irrespective of UI flag. |
| audit_event | bigint identity PK, actor_id nullable, action, target_type, target_id nullable, request_id, reason_code, occurred_at; allowlisted metadata only. Append-only runtime privileges. |
| app_setting | key PK, bounded typed JSON value, updated_at. No secrets or raw private content. Use environment for deployment configuration. |

One owner created by explicit authenticated local CLI, never default admin password or public bootstrap route. Serialize bootstrap and owner grant/revoke through a locked singleton/transaction and DB guard against removal of last owner (including account deletion). Profile provisioning idempotent; if missing, deny privileged action. Staff role alone does not grant private library access. Resolve the live session and current role for staff operations. Fresh MFA remains required for personal account deletion or export. No hardcoded trusted email.

### Phase 1: private library (no public sharing yet)
| Table | Columns and constraints |
|---|---|
| private_url | id PK, owner_id FK app_user, normalized_url, host, created_at; UQ(owner_id,normalized_url), UQ(id,owner_id). Never public or global. |
| bookmark | id PK, owner_id FK, private_url_id, original_url, title nullable, note nullable, saved_at, updated_at; UQ(owner_id,private_url_id), UQ(id,owner_id); composite FK(private_url_id,owner_id). |
| collection | id PK, owner_id FK, parent_id nullable, title, position, created_at; UQ(id,owner_id); composite self-FK(parent_id,owner_id); no self/cycle; max depth 8, tree mutations serialized per owner. |
| collection_item | collection_id, bookmark_id, owner_id, position; PK(collection_id,bookmark_id); both composite owner FKs, cascading on deletion. |
| personal_tag | id PK, owner_id, name, normalized_name; UQ(owner_id,normalized_name), UQ(id,owner_id). |
| bookmark_tag | bookmark_id, tag_id, owner_id; PK(bookmark_id,tag_id); both composite owner FKs. |
| import_batch | id PK, owner_id, idempotency_key, state, counts, created_at, expires_at; UQ(owner_id,idempotency_key). No raw files persisted; bounded validation, rollback or explicit per-row results. |

RLS on all private tables, including junctions and import batches. Use non-owner runtime role without BYPASSRLS; FORCE RLS as appropriate. Per authenticated request transaction: parameterized set_config('app.user_id', trusted session ID, true), and all queries through that same transaction client. Default deny if context absent. Never take owner_id from body or leak private search vectors/URLs through shared logs, counters or caching. Explicitly verify owner scope in service queries too. Tests use runtime role, not superuser. On bookmark removal delete unused private_url for that owner in same serialized transaction or safe cleanup. Account deletion removes all personal data; no shared URL row survives as accidental discovery telemetry.

Normalization: only absolute HTTP(S) URLs; reject embedded credentials, invalid port/scheme, control characters, oversized URLs (suggest 4 KiB limit). Normalize host and scheme, default ports; remove only an explicit allowlist of known tracking parameters by default; preserve meaningful query keys/order, path, case and fragments including hash-router links. Do not collapse HTTP/HTTPS or www hosts automatically. Preserve original URL and show preview. Do not fetch, resolve DNS, render remote favicons, follow redirects or call X during save/import. Sensitive signed links are private; never log full URLs. Do not silently overwrite notes on duplicates.

Import/export: Netscape HTML, CSV and versioned JSON; JSON is lossless for bookmark metadata, hierarchy and tags, CSV/HTML document limitations. 5 MiB, 5,000 rows, depth 8, title 300 chars, note 10,000 chars as initial configurable limits. Safe non-executing HTML parser, CSV formula-injection defense on export, no archive uploads. Preview counts and errors, duplicate policy skip by default or explicit merge; commit atomically for supported batch size; retry by idempotency key. Never use dangerouslySetInnerHTML with imported data. Define schemaVersion=1, collections with local IDs, bookmarks with original URLs and membership refs, tags; remap to owner on import.

### Phase 2: public editorial data (no shared private registry)
| Table | Columns and constraints |
|---|---|
| resource | id PK, slug UQ, canonical_url UQ, host, state draft/in_review/published/unpublished/redacted, current_revision_no nullable, title, description, created_by nullable, created_at, updated_at. Published requires valid revision; title/description projection updated only on publication. |
| resource_revision | resource_id FK, revision_no positive, author_id nullable, editorial_snapshot JSONB nullable only when redacted, summary, created_at, redacted_at nullable; PK(resource_id,revision_no). Composite deferred FK from resource(id,current_revision_no). Snapshot schema versioned/validated. |
| category | id PK, parent_id FK nullable, slug UQ, name; no cycles/depth >8. |
| resource_category / resource_tag | resource_id + category_id/tag_id PK/FK. Tag has normalized unique slug. |
| resource_claim | id PK, resource_id + revision_no composite FK, claim_type, value, evidence_url, observed_at, verification_state. Claims are revision-scoped, original summaries only. |
| resource_alternative | resource_id, alternative_id FK resource, reason, revision_no or editorial approval reference; PK pair; no self-reference. Show only published targets. |
| resource_submission | id PK, proposer_id FK, target_resource_id nullable, base_revision_no nullable, payload JSONB validated, state, assigned_reviewer_id nullable, idempotency_key, created_at, updated_at. UQ(proposer_id,idempotency_key); assigned reviewer != proposer; target/base must belong together for edits. |
| resource_review | id PK, submission_id FK, reviewer_id FK, decision, reason, created_at. No self-review enforced by service AND DB trigger; distinct reviewers for high-risk publication. |
| resource_vote | resource_id FK, user_id FK, value CHECK ±1, updated_at; PK(resource_id,user_id). Zero means delete. Cannot vote on unpublished resource; enforce state at write and query. |
| resource_credit | id PK, resource_id + revision_no FK, user_id nullable on account deletion, credit_type, awarded_at, revoked_at nullable; UQ per active person/type/revision, revocation audited. |
| contributor_application | id PK, user_id FK, motivation, expertise, sample links, state, reviewer_id nullable, reviewed_at, private reason; partial unique one pending application per user. No self-approval. |
| resource_report | id PK, resource_id FK, reporter_id nullable, reason_code, bounded details, state, reviewed_at. |
| suggestion | id PK, author_id FK nullable, title, body, state, staff_response, created_at. Feature request board; initially private submission, public approved items optional. |
| suggestion_vote | suggestion_id/user_id PK/FK, value ±1; only approved public suggestions, deferred until moderation capacity. |

Optional bookmark.resource_id is a nullable FK added only after public resources exist; set only by explicit save-from-directory or approved matching for that owner. Private saving never inserts a resource. Published resources may never point to private_url. Public search reads only published resource projections and approved claims; no raw submissions or revision snapshots. Drafts invisible even by slug. Do not expose unpublished targets in alternatives, counts, credits or sitemap. Publish/edit in one transaction: lock target and submission, compare expected base revision, validate evidence and reviews, create revision, update projection/relations, award credits, audit, invalidate public cache after commit. Stale revision returns 409. Revert by creating a new revision; legal redaction nulls affected snapshot and removes derived display fields/cache. No raw private content in audit history.

Votes and contributor statistics: one account/target, verified email for public actions, rate limit; no voter identities public; initially compute totals from indexed rows rather than speculative counter system. Credits count distinct accepted revision contributions, with per-type totals defined and revoked credits excluded. If counters become necessary update transactionally and reconcile. A sole owner may create initial editorial seed entries with explicit seed provenance and audit event (not self-approved community submissions); contributor submissions stay pending without independent reviewer. Seed 30–50 legitimately researched resources eventually, never fake prices, availability or verification dates. Owner supplies or manually verifies seed content; empty production list is preferable to fictional data.

### Phase 3: monitoring and jobs
| Table | Columns and constraints |
|---|---|
| health_check | bigint identity PK, resource_id FK, checked_at, outcome, HTTP status nullable, latency_ms nullable, reason_code, redirect_host nullable; index(resource_id,checked_at desc). |
| resource_health | resource_id PK/FK, state, state_reason, last_checked_at, last_success_at, last_changed_at, consecutive observations; operational data separate from editorial revision. |
| job | id PK, kind, bounded JSON payload (public resource IDs only), state queued/running/done/dead, run_at, attempts, max_attempts, lease_owner, lease_until, lease_token, dedupe_key UQ, last_error_code. |
| recurring_task | key PK, next_run_at, interval_seconds, enabled; claim atomically and insert deduped job. |
| worker_heartbeat | worker_id PK, started_at, last_seen_at, version; no fake health. |
| resource_watch | user_id/resource_id PK/FK, notify_on_change. Public resources only; private arbitrary URL monitoring not shipped. |
| notification | id PK, user_id FK, kind, resource_id nullable, created_at, read_at nullable, dedupe_key; UQ(user_id,dedupe_key); owner-only RLS. |
| incident | id PK, component, state, started_at, resolved_at nullable, reason_code; no sensitive payloads. |

Queue claims SELECT FOR UPDATE SKIP LOCKED; bounded batches and lease token fence completion, reclaim expired jobs, exponential backoff + jitter, dead jobs visible. At-least-once delivery with idempotent effects and unique observation/event key; worker death/replay cannot duplicate notifications. Use scheduler row locks, not multiple independent timers. Health initial Unknown; up/degraded/blocked/redirected/gone/unknown and editorial deprecated/parked distinct. 403/429 are blocked/rate-limited, not offline. 3 consistent independent observations over >=24h for durable status change (fresh first success may display observation, not verified functionality); human confirmation for deprecated, unsafe, parked or migrated. No automatic public assertion based on a single HTTP response. Retain checks 90d, completed jobs 30d, notifications 90d as initial policy pending legal review. Cap host frequency, jitter schedule, max concurrent jobs initially 2–4. Worker heartbeat 30s, stale 90s, offline 180s. Never treat heartbeat alone as successful work.

### Phase 4–5: editorial archive and fandoms (additive)
- archive_entry(id, kind trend/meme/ratio/iconic/thread, slug UQ, state, current_revision_no, editorial title/summary, timestamps); archive_revision composite PK, same-content current revision FK. archive_evidence(id, entry_id, revision_no, source_url, original editorial context, observed_at, availability unknown/available/removed); source URLs only, no scraped content or screenshots of deleted posts. archive_event(entry_id, date precision, occurred_at nullable, text, evidence_id); composite FKs ensure evidence belongs to entry/revision. origin_claim(entry_id, evidence_id, status confirmed/probable/earliest_documented/disputed/unknown, justification). Unknown origin is valid. No invented date precision.
- ratio_detail(entry_id PK/FK, kind='ratio' via checked composite FK or validated subtype trigger, original_source_url, response_source_url, relation_kind reply/quote/self, observed_at, original_likes nullable bigint, reply_likes nullable bigint, evidence_id, provenance manual). Only permitted human observations; null = unknown, denominator zero → null multiplier, no false verified badge. No automatic targeting, rankings by humiliating accounts or coordination. If metrics cannot be published under applicable terms, show editorial context and links without numbers.
- Archive-specific votes, credits, submissions, reviews and reports mirror resource invariants with concrete FKs. Shared application logic, not unsafe polymorphic foreign keys. Add only what phase uses. Editorial Top 10/20 sorted by NetLore votes, tie-break by stable ID; no global X coverage claim. Region tags describe editorial association and evidence, never infer user residence or audience location.
- fandom(id, slug, name, description, state, banner_ref optional, accent tokens validated), fandom_tag, fandom_entry (curated resource/archive links with concrete FK and exactly-one check), creator(id, public handle/source URL, editorial description), fandom_creator, fandom_follow, fandom_moderator (FK to fandom and app_user). Start with curated starter packs and tags, no DMs, unrestricted posting, reblog copies or follower competition. Content-style filters by post/topic, not a ragebait blacklist. Banner uploads only if safe storage and rights are established. Scoped moderator cannot access another fandom's writes.

### Phase 5C.1–5C.5: Mutuals and My Orbit

- Mutuals is owner-scoped. Use PostgreSQL for explicitly recorded contacts, relationships, private circles, fandom associations, and identity history. Enforce ownership in database queries and RLS. Use concrete same-owner relationships for data joined into the workspace, timelines, graph, and exports.
- 5C.1 establishes contacts and ownership. 5C.2 adds user-recorded identity memory and timeline. 5C.3 joins the workspace and existing routes. 5C.4 adds privacy controls, reminders, import/export, and security hardening. Decide schema and integration details only when each checkpoint is authorized.
- 5C.5 adds a functional private graph with React Flow (`@xyflow/react`) after license and compatibility review. Support pan, zoom, dragging, selection and a contact drawer, fandom clusters and private circles, identity history, search-to-focus, relationship filters, fit-to-screen, minimap, cluster expansion, mobile operation, and an accessible list alternative. Read associations from the owner's PostgreSQL data. Preserve the prohibition on automatic X scraping, account tracking, identity matching, and inference about relationships between other people.
- Phase 6D may reuse graph presentation for a separate public graph backed by public projections. Mutual records, associations, and graph data remain owner-scoped.

### Physical indexing, lifecycle, backup
Indexes: private bookmark(owner_id,saved_at desc,id), private_url(owner_id,host), collection(owner_id,parent_id), junction reverse FK indexes; GIN private per-owner title/note search with owner predicate; GIN public resource search and trigram title; resource(state,updated_at desc,id), submission(state,created_at), votes(resource_id), credit(user_id), jobs partial index on eligible state/run_at, audit(occurred_at). Add FK indexes by actual access paths. Use stable cursor pagination, no unbounded queries. No partitioning until measured. SQL constraints, indexes, grants and RLS in reviewed migrations. Separate runtime, DDL and test roles. Backup before destructive changes; local pg_dump/restore to separate DB, never wipe user data. Production encrypted backups and restore drill; document retention and reapply deletion events on restore. Published content unpublish/redact rather than arbitrary deletion. Account export and deletion workflow before public launch, clear retention notices and recovery procedure. Legal/retention values proposed, not legal advice.

## 4. External schema and routes
Use typed DTOs and strict allowlists; never serialize raw DB row. Owner and staff response cache no-store. Public reads can cache only explicitly published projections, invalidate on changes. Authentication on every protected server action/route; CSRF/origin validation, input size limits, same-origin session cookies. Typed error shape {code,message,requestId}; 401 unauthenticated, 403 forbidden, 404 hidden or nonexistent, 409 conflict, 422 validation, 429 throttled, 503 dependency unavailable. Do not reveal existence of someone else's private item.

| DTO | Allowed fields / viewer |
|---|---|
| MyBookmark | id, originalUrl, normalizedUrl, title, note, collectionIds, tags, savedAt, optional publishedResourceId; owner only |
| MyCollection | id, parentId, title, position, itemCount; owner only |
| ExportBundle | schemaVersion, exportedAt, collections, bookmarks, tags; owner only |
| PublicResource | id, slug, title, description, canonicalUrl, categories, claims with source/date/status, alternatives, health state/reason/checkedAt, communityScore, credits; published only |
| PublicProfile | handle, displayName, bio, approved contribution totals and public credits; explicit profile visibility; no emails, application text, private activity |
| StaffReview | submissionId, proposed public fields, evidence, base revision, state, assigned reviewer, diff, decision history; scoped staff only |
| OpsView | module key, actual state, last successful check, heartbeat age, queue depth, oldest job age, failure counts, last external probe if configured; admin only; no secrets |
| PrivateNotice | id, kind, published resource reference, createdAt, readAt; owner only |
| PublicArchive | editorial summary, kind, timeline, source URLs, evidence/uncertainty, manual observations if allowed, credits; published only |
| PublicFandom | slug, name, approved accent/banner, tags, published curated links/creators, spoiler controls; published only |

Routes by phase: 0 `/`, `/login`, `/register` (local/closed), `/account`, `/admin` (role gated), `/dev/styleguide` (dev-only or authorized staff), `/api/health/live`, `/api/health/ready`. 1 `/library`, `/library/collections/[id]`, `/library/import`, `/tools/url-cleaner`, `/tools/bookmark-converter`, `/tools/duplicate-bookmarks`, `/tools/timestamp-converter`. 2 `/discover`, `/resources/[slug]`, `/categories/[slug]`, `/contributors`, `/contributors/apply` (when open), `/u/[handle]`, `/suggestions`, `/admin/reviews`, `/admin/contributors`, `/admin/resources`, `/tools/ratio-calculator`, `/tools/engagement-calculator`. 3 `/library/watchlist`, `/notifications`, `/admin/ops`, `/admin/jobs`, `/tools/website-status`, `/tools/redirect-checker`, `/tools/website-metadata`, `/tools/wayback-lookup` only if verified no-cost permitted. 4 `/archive`, `/archive/[slug]`, `/culture/ratios`, `/culture/hall-of-fame`, `/culture/rewind`, `/culture/graveyard`, and staff `/admin/archive`. The legacy `/culture/notable` redirects to the Hall of Fame. 5 `/fandoms`, `/fandoms/[slug]`. Use server actions for same-site mutations; add REST only when needed, not duplicate all routes. If later extension needs API, version it and reuse services. API contracts for core operations: create bookmark idempotent by normalized URL and owner, update/delete by owner, collection move validates tree, bulk update bounded IDs, import preview/commit, submit/review/publish with expected revision, vote -1/0/1, report, admin ops read. Cursor pagination default 25/max 100; bulk max 100 unless bounded import.

Archive search reads current published titles and summaries. Public search offers separate Directory and Archive destinations. Saving an Archive entry uses a signed-in owner's normal Library workflow with the published NetLore address. The public Archive never reads Library records.

## 5. Tools catalog and privacy
Only working tools are published. No paid keys, no unofficial X endpoints, no third-party service fallback that quietly incurs charges. Anonymous tools never persist inputs or results. Client-side means no network request for the calculation and no telemetry on input.

| Tool | Phase | Behavior and gate |
|---|---|---|
| URL cleaner | 1 | Shared conservative normalization; preview before/after; user controls removal. |
| Bookmark converter | 1 | Local HTML/CSV/JSON conversion; clear fidelity limits. |
| Duplicate bookmark finder | 1 | Exact normalized duplicate groups, no auto deletion. |
| Timestamp converter | 1 | UTC/local time and X Snowflake ID decoding using BigInt; validate numeric range; does not prove post existence. |
| Ratio calculator | 2 | User-entered counts; delta and multiplier; zero denominator gives undefined, not infinity. |
| Engagement calculator | 2 | User-entered interactions and denominator (followers or impressions); labeled formulas; missing/zero denominator undefined. |
| Website status | 3 | Actual reachability observation; network gate required. |
| Redirect checker | 3 | Safe redirect chain; redact query secrets; no raw response. |
| Website metadata | 3 | Bounded plain-text title/description and selected headers; no scripts. |
| Wayback lookup | 3 conditional | Verify public API terms, rate limits and no payment first; otherwise omit integration and provide a plain link to archive.org. |

SEO: each enabled useful tool gets unique server-rendered title/description, canonical URL, working form above fold, method, example, limitations and related tools. Sitemap only published pages; noindex admin, account, internal search and result URLs. No templated keyword doorway pages, fabricated testimonials or fake verification. No promise of Google ranking. Manual profile engagement arithmetic is NOT a live X analytics checker. A manual visibility guide is NOT a shadowban test; do not create a misleading checker page. No X downloader, no X fetch even through the general-purpose network tools if the requested use would substitute for prohibited provider access; deny X/Twitter hosts in automated fetch policy for current scope.

## 6. SSRF, privacy, security and operations
Phase 3 network gate: a separate fetch process/container with no DB credentials, no cloud credentials, no access to host filesystem or private network, enforced egress filtering of loopback, link-local, private, multicast, reserved, metadata and other non-global IPv4/IPv6 ranges. Container alone is not network isolation. Restrict outbound HTTP(S) ports 80/443, DNS to approved resolver; authenticate calls from worker using restricted internal interface. Resolve and validate all resolved IPs, connect to a pinned validated address with proper Host/SNI and TLS validation. Repeat at every redirect; max 5 redirects; disallow credentials and non-HTTP(S) protocols. Reject noncanonical IP tricks, mapped IPv6, rebinding, redirects to internal hosts. 5s connect, 10s total, 2 MiB decompressed body; bounded headers, no cookies, no arbitrary user headers, no proxies inherited from environment, no browser automation. Never return raw HTML/response bodies or relay arbitrary bytes. Parse bounded plain text, escape output, fixed UA/contact, honor applicable access rules and robots policy. Rate limit per actor/IP, per host and globally; capped concurrency and daily request budgets. If network isolation cannot be demonstrated on the development machine, keep server tools and fetch-dependent checks disabled. Never bypass via Next.js server routes.

General security: application permission policy for every action, no authorization based on client role or hidden buttons. Validate all text/URLs; parameterized SQL; CSP, secure production cookies, CSRF defenses and safe external links; no untrusted remote images/favicons on private pages. No secrets in client code, error dumps or commits. No arbitrary HTML or script. Limit upload and request sizes, authentication attempts, voting/submission frequency. Use established auth primitives; do not implement password hashing or TOTP yourself. Add a documented break-glass recovery procedure that does not silently bypass MFA. Owner CLI is local-only, explicitly authenticated by OS/operator, auditable, never web accessible. Review dependency advisories before releases; do not auto-upgrade majors. User deletion, export, takedown and appeals are real workflows before public launch, not decorative pages. No ad trackers; aggregate first-party counters only if useful, no handles or private URLs in telemetry.

Admin console: separate `/admin` layout with staff identity and explicit exit; live session and role verified before data load. Phase 0 shows real auth/DB status, role management and audit, disabled/not-configured for absent services. Phase 2 adds review inbox, filters, evidence diffs, applications/invites, resources/categories, publication history, reports, votes and contributor counts. Phase 3 adds service health, job queue, dead jobs/retry (audited), heartbeat, last successful check, oldest pending job, incident history, notification health. Owner/admin manage roles; editors review scoped public content; moderator handles reports. No blanket access to private notes. Public readiness/liveness endpoints expose minimal status only. DB failure returns readiness 503; worker heartbeat age and last successful job distinguish degraded from offline. External uptime monitor from another machine/provider before public deployment; local environment marks it unconfigured until set up. An in-app dashboard cannot observe its own complete outage. Logs structured, bounded and sanitized; request ID and reason code only, no auth tokens or raw URL queries.

## 7. UI specification
[Phase 2.6](docs/UI_REHAUL_V2.md) documents the existing baseline through 4F. [UI Experience V3](docs/UI_EXPERIENCE_V3.md) is the Phase 4.5 baseline. [Phase 3 Glass](docs/UI_REHAUL_3.md) supersedes its visual rules for the authorized rehaul checkpoints. This plan governs architecture, security, and scope.

Keep design tokens centralized and verify contrast at 4.5:1 for normal text and 3:1 for necessary control boundaries. Preserve light, dark, and system preferences with the existing cookie and CSS fallback. Keep licensed fonts local with script fallbacks and control loading by route. Preserve semantic landmarks, a skip link, keyboard access, visible focus, 44 px touch targets, reduced-motion behavior, accessible dialogs, labeled status, and announced results. At narrow widths, wrap long labels and URLs and stack records where appropriate. Visualizations use actual data and identify their source and scope.

Page archetypes and navigation:
- Index: compact masthead, readily available search, filters, categories, and real content. Home displays enabled modules and links to usable workflows.
- Workspace: library collection tree, saved rows, detail pane; on mobile stack with back navigation. Quick save dialog URL/title/collection/tags/note, duplicate preview, explicit save and undo; clipboard read only on user action. Bulk selection bar, pagination, search, import/export. Empty first-action state, no decorative filler.
- Record: resource title/host, evidence line, claims with source and observed date, alternatives, history, credits, report/vote/save. Archive adds timeline and disputed-origin treatment. Do not nest buttons inside links.
- Tool: heading, real labeled input, result above fold, privacy note, method and limits, unique FAQ, related tools. Errors and results announced.
- Admin: queue-first table, small metrics and operational timestamps, filter rows, clear reason codes, no consumer sidebar. Separate layout and staff indicator.
- Fandom later: Tumblr-inspired tag feed, pinned guide, accent/banner, curated visual entries, starter packs and tag filters. Keep evidence and spoiler controls accessible; no unmoderated infinite feed.
Desktop rail exposes enabled Home/Discover/Library/Tools/Contributors/Profile and later Archive/Fandoms without overcrowding; mobile Home, Explore, Save (action), Library, Profile; hide/adjust unavailable actions instead of fake links. Global search when directory ships; private library search separate. Every view has loading/empty/error/stale/disabled states where applicable. Styleguide route uses clearly marked dev fixtures (not visible publicly), both themes, row/detail/dialog examples, long URLs and Hindi text. Manual reviewer checks 320/375/768/1024/1440, 200% zoom, keyboard/focus, text legibility, contrast, reduced motion, no-icon/grayscale, real data and failures. No Codex screenshots or visual iterations unless explicitly requested.

## 8. Implementation sequence — one checkpoint per instruction
Each checkpoint is a small working vertical slice; stop at the end and let owner manually review. Do not implement all phases in one prompt. Foundation migrations must precede domain migrations. No production deploy without approval.

| Checkpoint | Work | Acceptance / required technical checks |
|---|---|---|
| 0A Bootstrap | Inspect cwd, git and toolchain, scaffold Next/TS/Tailwind/npm, pin compatible versions, scripts, README, env example, AGENTS and status; minimal local shell | npm install/lockfile, lint/typecheck, one build; no external keys or services; dev command works for owner. |
| 0B Design foundation | Tokens, local font/license, primitives, light/dark/system, desktop/mobile shell, dev styleguide, real empty states | Contrast test, lint/typecheck; manual owner tests shell and fonts. No fake modules. |
| 0C DB/Auth | SQL migration runner, auth schema, app profiles, signup/login/logout, local SMTP or closed registration, session and recovery | Migrate empty test DB, auth success/failure/revocation, profile uniqueness, no secret leakage; owner checks forms. |
| 0D Roles/admin | RBAC, owner bootstrap, session checks, audit, flags, minimal health | Permission matrix, final-owner/concurrency protection, anonymous and member denial, audit immutability, DB unavailable state; owner checks separate admin. |
| 1A Library save/list | Private tables + RLS, URL parser, quick-save, inbox, edit/delete, paginated list | Cross-user read/write/FK denial, missing RLS context fails closed, dedupe/normalizer tests. First usable bookmarks! |
| 1B Organize/search | Nested collections, tags, notes, bulk actions, owner search | Cycle/depth and concurrent move tests, private search isolation; owner checks keyboard, mobile and 5,000-item list. |
| 1C Import/export + local tools | Preview and transactional import, export JSON/HTML/CSV, four local tools | 5,000 row bounded round-trip JSON, malformed import, CSV injection, duplicates, no accidental outbound calls. Owner imports own export. |
| 2A Directory | Public categories, resource detail, claims, alternative links, published-only search, seed workflow | No private leaks, unpublished slug blocked, public read DTO, canonical/sitemap. Owner verifies actual seed entries. |
| 2B Editorial | Submissions, revision publish/revert, review queues, reports, voting | Atomic publish and rollback, stale base conflict, self-review denied, concurrent vote integrity. |
| 2C Contributor/profile | Invites, credits, public opt-in profiles, application process closed by default, suggestions; two calculators | Credit revocation, review role boundaries, privacy, zero denominator; owner validates contributor UX. |
| 2D Public release gate | Recovery, verification, terms/privacy/takedown/deletion/export, rate limits, backup/restore, external monitor and hosting decision | No public launch until owner approves budget, legal review, operational and manual QA; no fake legal boilerplate presented as final. |
| 3A Fetch isolation | Deploy locally isolated fetch boundary and narrow protocol, adversarial test suite | Network-layer deny verified + DNS pinning/rebinding/redirect/internal ranges/size/time tests; if unavailable, disabled. |
| 3B PostgreSQL job infrastructure | Queue, scheduler, leases and retry | Crash recovery, concurrency, stale heartbeats. |
| 3C Automated resource monitoring | Idempotent observations and availability history | State transitions, access-limited statuses, approved-public scope. |
| 3D Watchlists and notifications | Owner-scoped watches and availability notices | RLS, deduplication, account export and deletion. |
| 3E Admin operational dashboard | Measured service and queue status, audited retries | Live staff authorization, failure and recovery. |
| 3F Network utilities | Status, redirects, metadata, and conditional archive lookup | Verified network boundary, rate bounds, sanitized outputs. |
| 3G Integration and hardening | Cross-hop provenance, readiness, regression coverage | Current approvals, permissions, and the deployment isolation gate. |
| 4A Editorial archive foundation | Entries, revisions, evidence, and independent review | Atomic publication, scoped access, withdrawal. |
| 4B Trends and meme origins | Cited origins, uncertainty, and historical events | Evidence integrity and recorded date precision. |
| 4C Insane Ratios | Manual comparisons, count permission, and count withdrawal | Evidence, distinct sources, zero denominator, count privacy. |
| 4D Hall of Fame and editorial charts | Top 10/20 and score distribution | Current published revisions, stable ties, private votes, NetLore scope. |
| 4E Internet Rewind and Graveyard | Dated events and editor-marked Removed sources | Partial dates, citation links, current revisions, owner manual acceptance. |
| 4F Archive integration | Integrate approved Archive workflows across the existing platform | Explicit 4E owner approval first. Verify publication, permissions, citations, date precision, routes, and cross-module behavior. |
| 4.5A Third-party component integration, themes and typography | Review catalogs, start the component registry, establish themes, fonts, wrappers, link styling and motion | License and compatibility review, contrast, accessible shared controls. |
| 4.5B Homepage, navigation and discovery redesign | Compact visual Home, bento, navigation, Discover and resource action rail | Responsive discovery, search, save and visit behavior, measured health. |
| 4.5C Library, tools and personal workspace redesign | Folders, bookmark views, workspace controls, tool identities and results, workflow steppers | Private data boundaries, existing CRUD, import/export, and tool execution. |
| 4.5C.1 Library hierarchy, decluttering, and drag-and-drop | URL-backed folders, expandable tree, compact controls, durable nesting and sibling order, and an accessible destination picker | Owner-scoped locked mutations, cycle and depth checks, direct memberships, and unchanged import/export formats. |
| 4.5D Profiles, account, documentation and admin polish | Public profile identity, account workspace, handbook and staff surfaces | Actual activity, compatible URLs, staff gates, handbook navigation. |
| 4.5E Archive visuals, mobile experience and final hardening | Timelines, ratio visuals, evidence, responsive layout, and regression checks | Recorded precision, publication and withdrawal, performance, accessibility, owner visual acceptance. |
| 5A Community foundation | Versioned staff-published hubs, categories and tags, typed resource and Archive links, scoped moderators, private follows and spoiler disclosures | Scope, independent approval, visibility on either side of an association, accessible defaults. See ADR 0009. |
| 5B Tumblr-inspired visual fandoms | Explore and private Following, category and tag filters, versioned local appearance presets, and curated resource and Archive feeds | Reading-order masonry, deferred spoiler previews, unchanged publication and moderator gates. |
| 5B.1 Fandom management corrections | Searchable staff workspace, retained draft inputs and protected previews | Preserve independent publication and role checks. |
| 5B.2 Fandom appearance and management | Appearance Studio, multilingual labels and search, and a reusable published-record picker | Versioned appearance and normalized names, with existing publication and association approval. |
| 5B.3 Initial fandom content | Validated editorial manifest and idempotent draft import starting with Gintama | Dry run, isolated database verification, guarded local apply, and independent publication. |
| 5C Creator directory | Curated public creator references | Approved sources, visibility and scoped edits. |
| 5C.1 Mutuals foundation | Private contacts and owner-scoped relationships | Cross-owner denial and database integrity. |
| Fluid UI and staff policy follow-up | Shared glass navigation, private folder previews, and live-session staff RBAC | Responsive and reduced-motion checks, revoked access, account verification, and independent review. |
| 5C.2 Identity memory and visual timeline | User-recorded identity changes and history | Owner-scoped records and evidence. |
| 5C.3 Mutuals workspace and integration | Private workspace, filtering and route integration | Owner-scoped reads, edits and lifecycle. |
| 5C.4 Privacy and productivity | Reminders, privacy controls, import/export, and hardening | Consent, scoped notifications, safe export and deletion. |
| 5C.5 My Orbit private knowledge graph | Interactive React Flow relationship graph and list alternative | Strict owner scope, explicit associations, mobile and keyboard support. |
| 5D Visual starter packs | Curated collections and visual starter packs | Published scope, accessible presentation and attribution. |
| 5E Community moderation | Scoped review, reports, moderation and audit | Per-fandom authority, independent review and privacy. |
| 5F Community integration | Integrate enabled community workflows | Permission regressions and owner review. |
| 6A Browser extension | Authorized capture and Library workflow | Minimal permissions and owner-scoped saves. |
| 6B PWA | Installable experience and scoped offline behavior | Cache privacy, update and logout behavior. |
| 6C Advanced search | Relevant search improvements for supported surfaces | Public/private isolation and bounded queries. |
| 6D Public knowledge graph | Graph of approved public projections | Strict separation from Mutuals and My Orbit. |
| 6E Recommendations | Authorized recommendations using permitted signals | Consent, clear scope and privacy. |
| 6F Lost & Found | Authorized recovery and discovery workflows | Source provenance and privacy. |
| 6G Sharing | Explicit opt-in sharing with scoped fields | Privacy, revocation, and owner control. |
| 6H Additional utilities | Browser-based URL editing and encoding, campaign links, QR, profile normalization, archive links, bulk link extraction and export, JSON, Base64, Unicode, and line comparison. Reuse the existing bookmark and timestamp tools. | No paid providers or implicit data collection. Library saves and public archive navigation are explicit user actions. |
| 7A Security | Security review, response and configuration hardening | Auth, RLS, SSRF, and [release evidence](docs/production-security.md). |
| 7B Reliability and backups | Readiness, PostgreSQL backups and isolated restore drill | [Recovery and alerting procedures](docs/release-gate.md). |
| 7C Performance | Bounded public rendering and crawl queries, existing lazy-loaded workspaces | Measured evidence and owner review. |
| 7D Legal and privacy | Policy drafts, rights, retention and jurisdiction review, distribution notices | [Owner and applicable review approvals](docs/production-legal-review.md). |
| 7E SEO | Canonicals, indexing controls and bounded sitemap | Published-only projections and explicit scope. |
| 7F Deployment | [Reference configuration and operational rehearsal](docs/production-deployment.md) | Isolated fetch, external monitoring, recovery and approved hosting. |
| 7G Final Owner QA and Public Launch | [Release candidate and decision](docs/release-candidate.md), [owner QA matrix](docs/release-qa.md), then separately authorized release | Verify all applicable owner, staging, security, legal, operations and launch gates. |

Phase 0A is the only task the initial Codex prompt authorizes. Phase 1 completion supports personal use. Phase 2D establishes public-release gates and Phase 7 closes production readiness. Live network features require verified fetch isolation. Each checkpoint requires authorization. Archive, fandoms, and later expansion remain independent of the MVP launch scope.

## 9. Testing and token budget policy
Owner handles all screenshot/visual testing, browser clicks, responsive visual review, Lighthouse/WebPageTest and layout feedback. Codex must not open browser, take screenshots, install browsers, run Playwright UI tests, generate mockups or repeatedly start dev server unless explicitly requested. This is a deliberate deviation from UI Plan screenshot evidence and automated visual gates. Mark visual checks `PENDING OWNER QA` until actual user review; do not claim axe/CLS/performance passes that were not measured. Automated nonvisual validation remains mandatory for relevant work: lint, typecheck, unit tests, DB migrations against disposable local test DB, permission/integrity integration tests, security tests, and contrast and dependency compatibility checks when affected. Run one production build per authorized implementation checkpoint and documentation consistency checks for documentation-only work. No full suite after every edit; run relevant tests at checkpoint boundary and broader tests at phase boundary. Do not suppress errors or relax TS, auth, RLS or constraints to make checks pass. If DB unavailable or user restricts execution, report exact command and mark NOT RUN; do not label verified. Use compact error output, inspect only relevant changed files, no verbose tree dumps or full logs. No paid calls, external deployment, large dependencies or destructive commands. User approves each checkpoint; version control commits only if requested (never push without explicit approval).

Release gate: implementation complete + technical checks passing + owner manual review + deployment/security/legal gates as relevant. Track `IMPLEMENTED`, `TECHNICALLY VERIFIED`, `PENDING OWNER QA`, `BLOCKED`, `RELEASED` separately. No zero-bug claim. On blocker, stop affected part; deliver working independent subset and explain. Keep WORK_STATUS.md short: checkpoint, changed features, commands actually run and results, pending owner checks, next checkpoint, ADR changes. Do not duplicate this entire specification into chat or status. Before new task read AGENTS.md + WORK_STATUS.md + only relevant plan section, git status/diff and targeted files. No scanning original PDFs again. No autonomous subagents unless authorized.

## 10. Manual acceptance checklist and commands
Codex supplies exact commands adapted to pinned stack and Windows PowerShell; standard scripts expected: `npm run dev`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run db:migrate`, `npm run test:db` (when implemented). Never assume unavailable scripts work. Owner checks: shell at 320 and desktop, theme toggle, typography/long labels, focus and keyboard, signup/login/MFA (when built), save X URL without API, duplicates, tags/collections, import/export, two-account isolation, admin layout and role denial, publication and redaction, actual health status. Each checkpoint gets 3–6 concise actions with expected outcomes; user can paste error or provide screenshot if desired. Do not store real passwords, cookies or private exported bookmarks in repository. Keep browser-generated fixtures local.

## 11. Sources and unverified assumptions
- NetLore Architecture Review v0.2, provided by owner, Dec 2 2026: blockers pp. 4–7; scope and schema pp. 8–15; security/ops pp. 15–18; roadmap/decisions pp. 19–23.
- NetLore UI Plan, provided by owner, Dec 2 2026: typography pp. 3–5; color/layout pp. 5–8; components pp. 8–10; acceptance decisions pp. 11–13.
- Better Auth database and email/password documentation: https://better-auth.com/docs/concepts/database and https://better-auth.com/docs/authentication/email-password (schema and recovery hooks must match pinned release). No exact dependency versions are asserted in this plan.
- The review's X pricing, caps and media/redistribution assertions are not independently established here. Exclusion of X APIs avoids relying on them. Wayback access, font/icon licenses, hosting cost, trademark/domain, legal obligations and production email/monitoring arrangements remain launch or module gates. No application code or migrations were executed in preparing this document. Proposed numeric limits are initial engineering defaults, subject to measured changes and owner approval.
The extension uses explicit one-time approval and revocable, expiring credentials scoped to Library save and collection names. The installable web app keeps offline caches limited to immutable static assets and a generic fallback. Advanced public search reads publication projections. Workspace search uses authenticated POST and owner-scoped retrieval, and never puts personal terms into a shareable URL.
