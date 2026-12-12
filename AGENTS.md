# NetLore — agent operating rules

Read this file, WORK_STATUS.md (if present), and only the relevant sections of IMPLEMENTATION_PLAN.md. That plan supersedes older PDFs/specs. Work in the current Git repository; inspect git status and existing code before changes. Never overwrite unrelated work.

## Scope and execution
- One explicitly authorized checkpoint at a time. First task is 0A only. Stop after checkpoint, do not auto-advance. No paid APIs, X API/scraping, unofficial data providers, paid services, AI API, Redis, cloud deployment or new external accounts. No speculative modules or fake functionality.
- Use stable compatible pinned versions, npm lockfile, TypeScript strict, SQL-first PostgreSQL migrations, Better Auth, Kysely/pg, Tailwind, Radix. Check local Node/npm/DB availability before using commands. No global installs or machine upgrades without permission. Use actual installed documentation when necessary, not large research loops.
- Prefer smallest clear implementation, real data/empty states, no premature abstractions. Follow tokens/design rules. No generic AI dashboard appearance. Never invent stats, live charts, verification or completed features.
- Do not modify or delete user data, reset DB, force push, overwrite uncommitted changes, expose credentials, install global software or deploy without explicit approval. Commits only if requested. Never push without approval.

## Roadmap and visual direction
- Keep 4E technically verified and PENDING OWNER QA until the owner explicitly confirms the manual review. Complete 4F Archive Integration before 4.5A. Phase 4.5 runs A–E before Phase 5. Phase 5 includes 5C.1–5C.5 Mutuals and My Orbit after 5C. Use the full sequence in IMPLEMENTATION_PLAN.md and await checkpoint authorization.
- Use the existing UI baseline through 4F. Follow `docs/UI_EXPERIENCE_V3.md` for Phase 4.5 and later. It supersedes previous aesthetic restrictions. Preserve existing route contracts, theme preferences, accessible controls, and backend permissions.
- Before adopting third-party components, review the exact source, free availability, license and distribution rights, dependencies, accessibility, and compatibility. Prefer reviewed source integration and reusable wrappers around real application data. Keep required notices, pin compatible dependencies, and inspect installer diffs. Create and maintain `docs/THIRD_PARTY_COMPONENTS.md` from the first integration. Record source URL, version, license, dependencies, files, modifications, and routes. Record blockers and verified free alternatives.
- Keep the in-app handbook and contextual help current when feature behavior, workflows, or limitations change.
- Human-readable names, tags and aliases support appropriate Unicode scripts and combining marks. Keep lookup normalization separate from display spelling and preserve permanent ASCII route slugs.

## Low-token / manual visual QA mode
- Do not open browser, take screenshots, use Playwright browser runs, install browsers, run Lighthouse or create mockups. Owner performs visual/interaction QA. Do not repeatedly start server or inspect page visually. Provide short manual checks and exact commands; mark PENDING OWNER QA.
- Run essential targeted nonvisual checks: lint/typecheck, unit tests for affected logic, isolated DB migration/integration and security tests when relevant. Run contrast and dependency compatibility checks for visual or dependency changes. Run one production build at the end of each authorized implementation checkpoint. Use documentation consistency checks for documentation-only work. Do not skip relevant auth/authorization/RLS/SSRF tests or suppress failures. If unable to run a check, report NOT RUN and reason. Never claim unexecuted tests passed.
- Use targeted file reads, `rg`, concise diff and error output. Avoid dumping lockfile, huge logs, entire source tree or repeated plan contents. Don't use subagents unless requested. No long design essays in chat; make changes directly, then short factual summary.
- Keep WORK_STATUS.md current and short (roughly 100 lines max): current checkpoint/status, implemented work, commands/result, manual QA pending, blockers, next checkpoint and ADR changes. Update README only for new setup/commands. Write brief ADRs only for consequential decisions. Never copy whole specification into status.

## Hard engineering constraints
- Private library and public directory physically separate; no private URL or notes in public search/logs. Owner-scoped authorization, composite FKs, RLS with transaction-local trusted user ID and non-owner role. Real DB constraints, no UI-only security.
- Administrative access uses the live authenticated session and database-backed roles or scoped permissions. Owners and Admins publish eligible routine editorial records under the Owner-managed publishing policy. Enforce independent review in Independent mode and for separately protected workflows. Optional sign-in MFA and sensitive personal account verification remain separate. Protect the final owner and keep publication atomic and revision checked. No secret logging, no production fixtures or public test routes.
- No fetching arbitrary URLs from web process. Network tools require proven isolated fetch service and SSRF suite in Phase 3. Otherwise remain disabled. Anonymous tools keep no inputs.
- A feature is implemented, technically verified, pending owner QA, blocked or released; never conflate these. Release requires relevant gates, not just a build.

## End-of-checkpoint response (keep compact)
1. Implemented (2–5 bullets, key files if needed).
2. Checks run and actual result; NOT RUN and blocker if any.
3. Commands for owner (PowerShell-compatible).
4. Manual review (3–6 checks and expected results).
5. Next checkpoint, explicitly not started.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
