<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/branding/wordmark-dark.svg">
  <img alt="NetLore" src="public/branding/wordmark-light.svg" width="233" height="64">
</picture>

# NetLore

A community-curated internet directory, personal bookmark workspace, and internet culture archive.

**Release candidate 1.0.0-rc.1 — deployed and development paused (18 December 2026).** The [production website](https://netlore-private-web.vercel.app/) is publicly accessible; Vercel Standard Protection remains enabled for previews and the separate worker retains All Deployments protection. Neon verifies 228 published entries, migration 050 and a successful scheduled worker run. Remaining release gates are documented below.

**Start here:** [Project completion checklist, deployment inventory and new-chat handoff](docs/PROJECT_HANDOFF.md) · [Current work status](WORK_STATUS.md) · [Release decision](docs/release-candidate.md).

## Features

- Search published resources, fandoms, creators and starter packs. Explore the Archive, Internet Rewind, Graveyard, Lost & Found and the public knowledge graph.
- Organize a private Library with collections, tags, import and export. Keep private Mutuals and explore their relationships in My Orbit.
- Create unlisted bookmark snapshots, share published entries, or save to Library through the optional Chromium extension. The installable PWA offers an offline fallback.
- Use browser-local utilities, submit editorial changes, and manage publication and operational queues in Content Studio.

## Architecture

NetLore uses Next.js App Router, React, strict TypeScript, Tailwind CSS, Radix and PostgreSQL through Kysely and pg. Better Auth supplies sessions. SQL migrations define roles, publication and row-level security.

```mermaid
flowchart LR
  Client["Web, PWA and extension"] --> App["Next.js application"]
  App --> Runtime["Restricted runtime role"]
  Runtime --> DB[("PostgreSQL")]
  Migrator["Migration role"] --> DB
  Worker["Separate worker role"] --> DB
```

Private Library and Mutuals data use owner-scoped policies. Public discovery reads publication projections. The unlisted snapshot endpoint resolves one opaque token to explicitly shared content. Staff access uses session roles, publishing policy and audit trails. See [sharing](docs/collection-sharing.md), [production security](docs/production-security.md) and the [architecture](IMPLEMENTATION_PLAN.md).

## Quick start

Install Node.js 22.14+ on 22.x, npm 11.6.1 and PostgreSQL 16+. The production security baseline is Node 22.24+ on 22.x.

For a fresh checkout, set `$source` to an approved private repository URL or the path of a local Git repository.

```powershell
$source = Read-Host 'Approved Git source URL or local repository path'
git clone -- "$source" netlore-checkout
Set-Location netlore-checkout
npm ci
npm run setup:local
```

Provision the loopback database and dedicated runtime and migration roles, then fill the generated environment files. [Local development and database setup](docs/local-development.md) · [Environment example](.env.example)

With PowerShell 7 and the managed Windows PostgreSQL layout, apply the schema explicitly on first setup:

```powershell
npm run dev:local:migrate
```

For subsequent starts use `npm run dev:local` for PostgreSQL and Next.js, or `npm run dev:all` for [managed schema checks, backed-up upgrades and worker grants](docs/local-development.md#windows-managed-startup) with a [configured worker](docs/background-worker.md). Run `npm run dev:worker` in a separate terminal when Next.js is already running. Check the app, schema, grants and heartbeat with `npm run dev:status`. Ctrl+C stops the programs launched by that invocation. To stop the configured local PostgreSQL cluster after clients disconnect, run `npm run db:stop`. Use `npm run db:status` for just the database.

For externally managed PostgreSQL on Windows, Linux or macOS, start the database yourself, explicitly run `npm run db:migrate` when applying a schema update, then start the app with `npm run dev`. The default app address is [127.0.0.1:3000](http://127.0.0.1:3000/).

After creating the initial local account, copy your profile handle from Account and run:

```powershell
npm run owner:bootstrap -- 'your_profile_handle'
```

## Development and operations

| Task | Command or guide |
| --- | --- |
| Source checks | `npm run lint`, `npm run typecheck`, `npm test` |
| PostgreSQL integration | [Disposable database setup](docs/local-development.md#verification-and-maintenance) |
| Safe cache preview | `npm run clean:cache` and the [cleanup guide](docs/local-storage.md) |
| Worker and monitoring | [Background worker](docs/background-worker.md) and [network isolation](docs/fetch-isolation.md) |
| Chromium extension | [Unpacked extension setup](docs/browser-extension.md) |
| Editorial data | [Content Studio](docs/content/initial/README.md) and [public catalog transfer](docs/editorial-catalog-transfer.md) |
| Production build and preflight | `npm run build:production`, `npm run production:check`, and [private staging setup](docs/production-deployment.md) |

The existing ₹0 deployment uses [Vercel Hobby and Neon Free](docs/free-staging.md), with a pooled web login and separate private hourly maintenance function/direct worker login. Migration 050 is already present on Neon. See the [handoff](docs/PROJECT_HANDOFF.md#2-deployment-architecture-and-verified-state) for current evidence, public deployment status and remaining release checks. Do not rerun provisioning or transfer the development dump. Keep source and worker private. The [staging comparison](docs/staging-options.md) covers alternative hosting.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/app` | Public, account and staff routes |
| `src/modules` | Domain services and authorization boundaries |
| `src/components`, `src/styles` | Shared controls and Glass UI |
| `migrations`, `tests` | SQL history and regression coverage |
| `worker`, `fetch-service`, `extension` | Separately configured runtimes |
| `branding`, `public`, `docs` | Asset provenance, production assets and runbooks |

## Release and licensing

Owner browser and accessibility review, public-deployment checks, recovery/alerts and legal sign-off remain open. Hosted registration requires verified email delivery. Live fetch-based checks require the separately verified isolation boundary. [QA matrix](docs/release-qa.md) · [Release gates](docs/release-gate.md)

NetLore's project license awaits the owner's decision. Third-party notices and supplied artwork provenance are documented separately. Keep repositories containing these source files private until publication and licensing are approved. [Third-party components](docs/THIRD_PARTY_COMPONENTS.md) · [Branding](docs/branding.md)

See the [private GitHub and staging handoff](docs/github-handoff.md) for the first push, hosted checks and staging prerequisites.
