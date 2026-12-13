# Production deployment rehearsal

For **private Vercel and Neon staging**, follow the [free staging runbook](free-staging.md) instead of the persistent-worker steps below. Its required readiness check uses the latest scheduled maintenance result. Never give Vercel the migration URL.

The reference starts a web app and a separate worker against PostgreSQL on an internal Compose network. Only the explicitly selected ingress profile publishes ports. See the [provider comparison](staging-options.md) for Railway and Vercel with managed PostgreSQL. Use the Compose workflow below to rehearse on the approved private target.

The image uses Node 22.24.0 and npm 11.6.1. Recheck current security releases before deploying. Use the same approved HTTPS origin at build and runtime. The build uses an unreachable PostgreSQL endpoint and an ephemeral build credential. Keep the real environment files and secrets outside the build context. The app and worker run as the unprivileged `node` user. The base Compose stack leaves outbound monitoring disabled. A separately attested [Linux fetch service](fetch-isolation.md) is required to enable it.

## Environment configuration

| Setting | Scope |
| --- | --- |
| `NETLORE_DOMAIN` | Approved public hostname for the reference Compose project. Use a host you control and verify DNS and certificates independently. |
| `APP_ORIGIN`, `BETTER_AUTH_URL` | Identical HTTPS origins, with no path or trailing slash. Public build and runtime configuration. |
| `BETTER_AUTH_SECRET`, `DATABASE_URL` | Required web secrets. Generate a new 32-byte random secret. The URL must use the dedicated `netlore_runtime` role. |
| `MIGRATION_DATABASE_URL`, `WORKER_DATABASE_URL` | Direct PostgreSQL credentials for `netlore_migrator` and `netlore_worker`. Supply only to the corresponding process or to the restricted preflight operator. The worker holds a session lock, so a transaction-pooled endpoint is incompatible. |
| `NETLORE_WEB_ENV`, `NETLORE_WORKER_ENV`, `NETLORE_MIGRATION_ENV`, `NETLORE_POSTGRES_PASSWORD_FILE` | Paths to restricted host files for Compose. Provide distinct database passwords. Access to Docker is privileged. The grant task needs the migration role and an already provisioned worker role. |
| `NETLORE_REQUIRE_WORKER` | Set to `1` when a worker is a required runtime dependency. Readiness then also requires a heartbeat in the last 90 seconds. |
| `NETLORE_CONTACT_EMAIL`, `NETLORE_BACKUP_DIR` | Genuine public contact, and a restricted writable directory for preflight and backups. Validate encrypted off-host copies and deletion-ledger retention separately. |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSFILE` | Direct database endpoint and approved backup credentials for the separate operator. Use native dump tools and a restricted password file. Prefer certificate verification across external networks. |
| `NETLORE_EXTENSION_ORIGIN` | Optional exact origin for the installed Chromium extension. Configure and test in the target installed package. |
| `LOCAL_AUTH_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Local development only. Production registration stays closed. The built-in local SMTP capture provides no production recovery or email verification. |
| `NETLORE_NETWORK_TOOLS_ENABLED`, `NETLORE_FETCH_TOKEN`, `NETLORE_FETCH_EGRESS_VERIFIED`, `NETLORE_FETCH_DNS`, `NETLORE_FETCH_CONTACT` | Separate attested outbound service only. The web app never receives the fetch token. |

For the reference candidate use `NETLORE_NETWORK_TOOLS_ENABLED=0` and skip the fetch configuration. Use `0` or `1` for the readiness switch; set it to `1` when rehearsing worker-dependent features. Test exact production values with `npm run production:check` in a restricted operator environment holding both role URLs. `PASS` covers the named check, `FAIL` exits nonzero, `PENDING` requires evidence from the owner or target, and `DEFERRED` identifies an optional feature left off. A successful command leaves the release decision with the owner.

## Private Linux host

Start with 2 vCPU, 4 GiB RAM and 50 GiB persistent SSD for a small private trial. Prefer 4 vCPU and 8 GiB for on-host builds. These are sizing estimates. Measure build memory, disk growth and latency on the actual host. Install Docker Engine with Compose v2. Restrict administration to trusted operators. Keep PostgreSQL and ports 3000 and 5432 off the public network. Use an access-controlled network for staging. Caddy alone does not restrict the site to invited testers.

Create `/etc/netlore` with mode 0700 and operator-only files with mode 0600. Use these file contents, replacing every placeholder, with distinct URL-safe passwords. Keep the PostgreSQL administrator password alone in `postgres.password`.

```dotenv
# staging.compose.env
NETLORE_DOMAIN=<staging-hostname>
NETLORE_WEB_ENV=/etc/netlore/web.env
NETLORE_WORKER_ENV=/etc/netlore/worker.env
NETLORE_MIGRATION_ENV=/etc/netlore/migrate.env
NETLORE_POSTGRES_PASSWORD_FILE=/etc/netlore/postgres.password

# web.env
APP_ORIGIN=https://<staging-hostname>
BETTER_AUTH_URL=https://<staging-hostname>
BETTER_AUTH_SECRET=<new-random-secret>
DATABASE_URL=postgresql://netlore_runtime:<runtime-password>@db:5432/netlore
NETLORE_CONTACT_EMAIL=<operator-email>
NETLORE_REQUIRE_WORKER=1
LOCAL_AUTH_ENABLED=false

# worker.env
WORKER_DATABASE_URL=postgresql://netlore_worker:<worker-password>@db:5432/netlore

# migrate.env
MIGRATION_DATABASE_URL=postgresql://netlore_migrator:<migration-password>@db:5432/netlore
```

Compose forces network tools off and clears the worker's isolation flag. Keep them disabled. The preflight operator separately needs a restricted `NETLORE_BACKUP_DIR` and access to the service settings on the private network. Do not put migration or worker credentials in the web container.

## Initialize and rehearse

Use an approved host, a new Compose project and fresh volumes for staging. Keep inbound traffic closed. The Compose interpolation file sets the domain and four protected file paths described above. Generate the auth secret with `node -p "require('node:crypto').randomBytes(32).toString('base64url')"`. Use distinct database passwords and the private hostname `db` in the container URLs.

On Linux, use the following after cloning the approved revision. Substitute the location of the protected interpolation file.

```bash
set -euo pipefail
stage=(compose --env-file /etc/netlore/staging.compose.env -p netlore-staging -f deploy/compose.yaml)
docker "${stage[@]}" config --quiet
docker "${stage[@]}" up -d --wait db
docker "${stage[@]}" exec db psql -U postgres -d netlore
```

On a fresh volume only, run these in `psql`. Enter the three matching passwords at the prompts.

```sql
\set ON_ERROR_STOP on
CREATE ROLE netlore_migrator LOGIN;
CREATE ROLE netlore_runtime LOGIN;
CREATE ROLE netlore_worker LOGIN NOINHERIT;
\password netlore_migrator
\password netlore_runtime
\password netlore_worker
ALTER DATABASE netlore OWNER TO netlore_migrator;
REVOKE CONNECT ON DATABASE netlore FROM PUBLIC;
GRANT CONNECT ON DATABASE netlore TO netlore_runtime, netlore_worker;
\q
```

For each approved release use the exact commit that passed CI. Preserve the last compatible images and verify a fresh backup before upgrades. Drain existing web and worker services for incompatible changes. Run this block once from the same Bash shell. The operator container applies the migration chain and worker grants before startup. A failed command stops the release.

```bash
docker "${stage[@]}" build web worker migrate
docker "${stage[@]}" run --rm migrate sh -ec 'node --import tsx scripts/migrate.ts && node --import tsx scripts/grant-worker.ts'
docker "${stage[@]}" up -d --wait --wait-timeout 180 web worker
docker "${stage[@]}" ps
docker "${stage[@]}" exec -T web node -e 'Promise.all(["live","ready"].map(async p=>{const r=await fetch("http://127.0.0.1:3000/api/health/"+p); console.log(p,r.status); if(!r.ok)process.exitCode=1}))'
```

Before enabling ingress, provision the target Owner as described below and follow the [public catalog transfer](editorial-catalog-transfer.md) through validation, authenticated draft batches and review. Do not restore local accounts or private data. Point the staging hostname at the approved ingress, remove incorrect IPv6 records, enforce private access and verify the certificate challenge can reach Caddy. Only then run `docker "${stage[@]}" --profile approved-ingress up -d proxy`. Check HTTPS, canonical redirects and access denial outside the approved network. Keep ingress off if certificate validation and private access cannot both be arranged.

Schedule daily verified database dumps and deletion-ledger exports from a restricted operator with private DB access. Encrypt and copy both off-host, alert on a missed backup, and test restoration before relying on them. From an independent probe with private access check HTTPS liveness and readiness every minute, alert on repeated failures and verify recovery notifications. See [backup and incident procedures](production-operations.md). Test a rollback to the retained web and worker images on a compatible schema before accepting the target.

```powershell
$config = Read-Host 'Absolute path to the protected Compose interpolation file'
$stage = @('compose', '--env-file', $config, '-p', 'netlore-rc1', '-f', 'deploy/compose.yaml')
docker @stage config --quiet
docker @stage up -d db
docker @stage exec db psql -U postgres -d netlore
```

In `psql`, follow the [role setup](local-development.md#first-setup) and [worker setup](background-worker.md). Compose creates `netlore` already, so use `ALTER DATABASE netlore OWNER TO netlore_migrator;` in place of that database’s CREATE command. Exit with `\q`.

```powershell
docker @stage build web worker migrate
docker @stage run --rm migrate
docker @stage run --rm migrate node --import tsx scripts/grant-worker.ts
docker @stage up -d web worker
docker @stage exec -T web node -e 'if(process.getuid()===0)process.exit(1); Promise.all(["live","ready"].map(async p=>{const r=await fetch("http://127.0.0.1:3000/api/health/"+p); console.log(p,r.status); if(!r.ok)process.exitCode=1}))'
docker @stage exec -T worker node -e 'if(process.getuid()===0)process.exit(1); console.log("worker user",process.getuid())'
docker @stage logs --tail 30 worker
docker @stage port db 5432
```

Expect non-root service users, two HTTP 200 checks, structured worker startup logs, and no host binding for PostgreSQL. Wait for a recent heartbeat before checking readiness when it is required. Run `npm run production:check` on the approved Node version from a restricted operator environment that can reach the private database and backup directory. At the end of the isolated rehearsal use `docker @stage stop`, then check for a clean worker stop in the logs and a stopped state after restarting web alone. Preserve the staging volume for review.

Use [the existing owner bootstrap](../README.md) for an already created authorized account. Registration is local-development-only. For disposable QA, provision clean staging users on the isolated staging database through the supported local registration path before starting production mode. Keep the signup process outside the target ingress. If there is no approved account source for the target, initial owner provisioning remains blocked. Trusted mode supports a single Owner for routine publication. Use the normal role workflow for any reviewers needed for protected changes. Use the [public catalog transfer](editorial-catalog-transfer.md) to prepare the editorial catalog separately from accounts and private data.

Verify the [release gates](release-gate.md) before enabling ingress. Enable the `approved-ingress` profile only during a separately authorized window with TLS and firewall rules ready. Caddy obtains certificates when that profile starts. Check both health URLs from the independent monitoring environment and verify alert delivery there.

## Email rehearsal

Use the [local capture setup](local-development.md#local-email) with a disposable account first. Request a verification code and confirm it expires, rejects reuse and respects the attempt limit. Request a password reset and check the configured link origin, the 15-minute expiry, single use and revocation of existing sessions. Review generic failure responses and rate limits without copying codes or links into logs.

Public registration stays closed. Before enabling it, approve a real delivery path and sender domain, then repeat verification and reset with a controlled real inbox on approved HTTPS staging. Record receipt and sender identity, expiry and replay behavior, delivery failures, and handling of rate limits. The local capture route provides no evidence of real delivery.

Keep immutable copies of the previous application images. Before updates, verify a fresh backup and check migration compatibility. Apply migrations once, update services, and verify health and critical paths. Roll back application images only while the applied schema supports them. For schema/data recovery, restore to an isolated database, verify and replay the ledger, then obtain approval for cutover. See the [operations runbook](production-operations.md).
