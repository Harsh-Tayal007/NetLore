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

Use `dev:all` for managed startup, or `dev:worker` for just the worker against a prepared database. Both require the direct worker URL. The combined command also requires the migration URL. All three logins must target the same local database. The managed command checks the cluster start time and loopback addresses, compares SQL checksums, applies missing migrations and repairs missing worker grants. A current schema with complete grants skips writes and backups. Only an empty database can initialize without a backup.

For an upgrade, stop the app and workers in their own terminals. In `.env.migrate.local` set `NETLORE_BACKUP_DIR` to an existing, access-restricted, absolute directory outside the checkout, `PGUSER` to the approved full backup login, `PGPASSFILE` to its private password file and `NETLORE_PG_BIN` to the matching PostgreSQL client directory if needed. Use a password-file entry for `127.0.0.1` and the configured port and database. The command creates a fresh dump and checks its digest and archive catalog before migration. A failed check stops startup. Investigate divergent history before retrying. Keep full restore rehearsals separate. The explicit `dev:local:migrate` command remains a manual migration path.

`dev:status` reads schema and grant status with the migration login. Operations reports minimum database readiness. The web role has no migration-table access. If multiple workers report, keep the session-lock holder. Use the worker terminal start times and [worker guide](background-worker.md) to identify a legacy process. Press Ctrl+C only in that legacy terminal. Wait 90 seconds and check again. A child startup failure stops its managed sibling. Ctrl+C drains managed children and PostgreSQL stays available. Stop the app and worker before running `db:stop`.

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
