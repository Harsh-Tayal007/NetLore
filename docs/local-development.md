# Local development

Use Node.js 22.14 or newer on 22.x, npm 11.6.1 and PostgreSQL 16 or newer. The production baseline is Node 22.24 or newer on 22.x. Managed Windows startup uses PowerShell 7. Linux and macOS use an independently managed local PostgreSQL instance.

## First setup

```powershell
npm ci
npm run setup:local
```

The setup command creates missing runtime and migration environment files and generates a local auth secret. Existing environment files are preserved. Set up PostgreSQL on loopback. Reuse existing database roles when available. For a fresh local cluster, connect as its administrator and run:

```sql
CREATE ROLE netlore_migrator LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
CREATE ROLE netlore_runtime LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
\password netlore_migrator
\password netlore_runtime
CREATE DATABASE netlore OWNER netlore_migrator;
REVOKE CONNECT ON DATABASE netlore FROM PUBLIC;
GRANT CONNECT ON DATABASE netlore TO netlore_runtime;
```

| Location | Configuration |
| --- | --- |
| `.env.local` | Use matching `APP_ORIGIN` and `BETTER_AUTH_URL` such as `http://127.0.0.1:3000`. Set the generated `BETTER_AUTH_SECRET` and a `DATABASE_URL` for `netlore_runtime`. Enable local-only registration with `LOCAL_AUTH_ENABLED=true` when needed. |
| `.env.migrate.local` | Set `MIGRATION_DATABASE_URL` for `netlore_migrator` on the same local database. |
| `.env.worker.local` | Set `WORKER_DATABASE_URL` for the separate worker role. [Worker guide](background-worker.md) |
| Backup shell | Set the dedicated backup role and PostgreSQL client variables. Store the password in a protected PostgreSQL password file or local secret store. [Backup and recovery](production-operations.md) |
| Optional and production settings | See [.env.example](../.env.example) and [deployment](production-deployment.md). Use local SMTP capture for development email. Remote network checks require the isolated fetch and worker configuration. |

Use PostgreSQL URLs in the form `postgresql://netlore_runtime:<password>@127.0.0.1:5432/netlore` with URL-encoded passwords.

## Windows-managed startup

```powershell
npm run db:status
npm run dev:local
npm run dev:worker
npm run dev:all
npm run dev:status
npm run dev:local:migrate
npm run db:stop
```

The ordinary startup command starts the configured cluster if needed and keeps its schema intact. Use the migration command when applying a schema update. The defaults use the local application data folder under `NetLore/local-dev`, with `postgresql/bin/pg_ctl.exe` and `data` inside it. Set `NETLORE_LOCAL_PG_ROOT` for a different root or `NETLORE_LOCAL_PG_BIN` and `NETLORE_LOCAL_PG_DATA` for separate paths.

Choose `dev:all` to start missing app and worker processes, or `dev:worker` for just the worker. Both commands require `.env.worker.local` with the dedicated role pointing directly at the app's database. Apply migration 047 and refresh worker grants before starting the updated worker. Stop an older worker through its own terminal or service manager first. A child startup failure stops its managed sibling. Ctrl+C drains managed children and PostgreSQL stays available. Stop the app and worker before running `db:stop`, which waits for clients of the verified cluster to disconnect. The combined status uses the optional local migration connection to read the restricted heartbeat view.

On Linux, macOS or Windows with an independently administered local PostgreSQL instance, start the database using your installation's service command and run `npm run db:migrate` followed by `npm run dev`.

Create the initial local account through `/register`, then copy its profile handle from Account and run:

```powershell
npm run owner:bootstrap -- 'your_profile_handle'
```

Owner bootstrap is audited. Account Security offers optional sign-in MFA and recovery codes. For authorizing extension connections and reminders, see [browser extension](browser-extension.md) and [worker setup](background-worker.md).

## Local email

Use a local SMTP capture inbox bound to loopback with forwarding disabled. Set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025` and `SMTP_FROM=netlore@example.test` in `.env.local` and restart the dev server. Test verification and recovery using the same app origin.

## Verification and maintenance

- Run `npm run lint`, `npm run typecheck` and `npm test`.
- The Windows disposable runner can run `scripts/test-postgres-local.ps1 -Suites sharing,directory` with a local PostgreSQL toolchain. Tests apply schema changes only to their own databases.
- `npm run clean:cache` previews generated artifacts. See [storage maintenance](local-storage.md).
- `npm run build:production` uses Webpack. On Windows, set `$env:NETLORE_ISOLATED_BUILD = '1'` to keep production artifacts separate from the dev server and use the same setting for `npm run start`.
