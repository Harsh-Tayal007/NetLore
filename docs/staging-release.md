# Private staging · NetLore e142f71

[Verified source](https://github.com/Harsh-Tayal007/NetLore/commit/e142f71da3032ae284db4a8d7d55cc054552efe2) · [Hosted CI](https://github.com/Harsh-Tayal007/NetLore/actions/runs/49111227459). Commands below are for a separately approved rehearsal. No infrastructure has been deployed.

Use only `catalog/editorial-catalog.json` and its checksum on staging. Never upload the private dump, local environment, accounts or receipts. Expect 113 Resources, 20 Fandoms, 30 Archive entries, 50 Creators and 15 Starter Packs. Catalog digest `b7180ee07500f164e4a78da02ab11b2f0caced7c7e33ab04b7747667d67ec63e`.

## Both targets

Start in a clean checkout of the approved commit. Use Bash and direct PostgreSQL 17 connections. Keep PostgreSQL private. Use one worker and disable outbound fetch. Keep traffic restricted to authorized testers, including during DNS and certificate setup. HTTPS alone does not restrict access.

```bash
set -euo pipefail
umask 077
rev=e142f71da3032ae284db4a8d7d55cc054552efe2
test "$(git rev-parse HEAD)" = "$rev"
test -z "$(git status --porcelain)"
```

Use the [environment file templates](production-deployment.md#private-linux-host) with fresh secrets, an operator email, matching HTTPS origins and distinct role passwords. Set `LOCAL_AUTH_ENABLED=false`, `NETLORE_REQUIRE_WORKER=1` on web, `NETLORE_NETWORK_TOOLS_ENABLED=0` on both services and `NETLORE_FETCH_EGRESS_VERIFIED=0` on worker. Omit fetch credentials. Use verified TLS over any external DB connection.

Save this as `/etc/netlore/roles.sql` on the restricted operator host. Run once in a **new** netlore database with an authorized DBA. Use interactive password prompts.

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
```

## Linux VPS · preferred

Plan 2 vCPU, 4 GiB RAM and 50 GiB persistent SSD, preferably 4 vCPU and 8 GiB for local builds. Install Docker Engine and Compose v2. Use the protected files above. Only the proxy binds host ports. For later releases, take a verified target backup before migration and drain old workers and incompatible app versions.

```bash
dc() { docker compose --env-file /etc/netlore/staging.compose.env -p netlore-staging -f deploy/compose.yaml "$@"; }
dc --profile operator --profile approved-ingress config --quiet
dc up -d --wait db
# First installation only. Skip the next two commands for upgrades.
dc cp /etc/netlore/roles.sql db:/tmp/netlore-roles.sql
dc exec db psql -X -U postgres -d netlore -f /tmp/netlore-roles.sql
# Once per release
dc --profile operator build web worker migrate
dc run --rm migrate sh -ec 'node --import tsx scripts/migrate.ts && node --import tsx scripts/grant-worker.ts'
dc up -d --wait --wait-timeout 180 worker web
dc ps
dc --profile approved-ingress run --rm --no-deps proxy caddy validate --config /etc/caddy/Caddyfile
```

Provision a clean staging Owner before import. The bootstrap CLI requires an existing target profile and both client URL and PostgreSQL server address on loopback. For isolated QA only, use the [local signup procedure](production-deployment.md#initialize-and-rehearse) against the fresh target over a private operator connection, then stop that temporary process. Never expose that signup endpoint. For Compose use a separate protected `bootstrap.env` containing only the migration URL with host `127.0.0.1` and no query string. Run inside the DB network namespace.

```bash
read -rp 'Target profile handle: ' handle
docker run --rm --network "container:$(dc ps -q db)" --env-file /etc/netlore/bootstrap.env \
  "$(dc images -q worker)" node --import tsx scripts/bootstrap-owner.ts "$handle"
# Only after access restrictions, DNS A/AAAA and Caddy certificate challenges are ready
dc --profile approved-ingress up -d proxy
```

## Railway alternative · conditional

Use an approved project with a staging environment, a persistent PostgreSQL service and separate `migrate`, `worker` and `web` services. Restrict DB access, disable automatic deployments, set the migration service to run once with no restart, and keep worker at one always-on replica. Use the same role-specific variables with direct private DB addresses in place of `db`. Give only the migration service `MIGRATION_DATABASE_URL`. Set web `PORT=3000`, `APP_ORIGIN` at build and runtime, and health path `/api/health/ready`.

From a private DBA shell with PGHOST, PGPORT, PGUSER and PGPASSFILE set, run once against the fresh PostgreSQL instance.

```bash
createdb netlore
psql -X -d netlore -f /etc/netlore/roles.sql
```

Stop if the service cannot provide role creation, database ownership or a supported target Owner. A remote database URL cannot run the loopback bootstrap CLI. No remote bootstrap bypass is available.

The final Dockerfile stage is web. Use a temporary source archive ending at the existing operations stage for worker and migration. Set the **migrate** start command to `sh -ec 'node --import tsx scripts/migrate.ts && node --import tsx scripts/grant-worker.ts'`. Keep the image defaults for worker and web. From an authorized [Railway CLI](https://docs.railway.com/cli/up) session run each stage after checking the last one succeeded.

```bash
read -rp 'Approved Railway project ID: ' project
stage=$(mktemp -d)
mkdir "$stage/ops" "$stage/web"
git archive "$rev" | tar -x -C "$stage/web"
git archive "$rev" | tar -x -C "$stage/ops"
sed '/^FROM .* AS web$/,$d' "$stage/web/Dockerfile" > "$stage/ops/Dockerfile"
grep -q '^FROM dependencies AS operations$' "$stage/ops/Dockerfile"
upload() { railway up "$stage/$1" --path-as-root --project "$project" --environment staging --service "$2"; }
upload ops migrate
# Require successful migration and grants in deployment logs before proceeding
upload ops worker
upload web web
```

Verify [build arguments](https://docs.railway.com/builds/dockerfiles), private connectivity and [health checks](https://docs.railway.com/deployments/healthchecks) on target. Only after tester access controls are effective, configure the approved domain on web port 3000, apply the provider DNS records and verify [managed HTTPS](https://docs.railway.com/networking/public-networking). Do not expose the operator or worker services.

## Verify and transfer · either host

Use a dedicated clean operator checkout with Node 22.24.0 and npm 11.6.1 and private target access. Use protected environment files under `/etc/netlore` with operator-reachable target addresses. Supply all three role URLs, web settings and `NETLORE_BACKUP_DIR` only to preflight. Use the runtime role and staging auth settings for catalog transfer. Clear inherited development variables. Keep secrets out of logs. Require working HTTPS, external access denial, a fresh heartbeat and both HTTP 200s before transfer.

```bash
npm ci
node --env-file=/etc/netlore/preflight.env --import tsx scripts/check-production.ts
read -rp 'Approved staging HTTPS origin: ' origin
curl -fsS "$origin/api/health/live"
curl -fsS "$origin/api/health/ready"
# Private backup operator only, using PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSFILE and PostgreSQL 17 tools
read -rp 'Restricted backup root: ' NETLORE_BACKUP_DIR
npm run db:backup -- create "$NETLORE_BACKUP_DIR"
read -rp 'Newly created backup folder path: ' backup
npm run db:backup -- verify "$backup"
node --env-file=/etc/netlore/migrate.env --import tsx scripts/account-deletions.ts export "$backup/deletions.json"
```

Place only the approved catalog and checksum in `/srv/netlore-transfer`. Sign in on the target as Owner or Admin. Run in a private terminal without shell tracing. The cookie is the full target session name=value. Do not save it to disk.

```bash
dir=/srv/netlore-transfer
(cd "$dir" && sha256sum -c editorial-catalog.json.sha256)
file="$dir/editorial-catalog.json"
npm run catalog:transfer -- validate "$file"
(
  export NODE_ENV=production
  read -rsp 'Target session cookie: ' NETLORE_IMPORT_COOKIE
  export NETLORE_IMPORT_COOKIE
  transfer() { node --env-file=/etc/netlore/web.env --import tsx scripts/editorial-catalog.ts "$@"; }
  transfer plan "$file"
  read -rp 'Reviewed digest to authorize one draft batch, blank to stop: ' digest
  if [[ -n "$digest" ]]; then
    transfer apply "$file" "$digest" 25 | tee "$(mktemp "$dir/receipt.XXXXXXXX")"
  fi
)
```

Review in [the documented order](editorial-catalog-transfer.md#plan-and-apply-on-private-staging). Repeat the plan and explicit batch confirmation as dependencies unlock. Apply creates taxonomy and proposals. Publication is a separate staff decision. Reconcile counts and references after review.

## Rollback and remaining gates

- Retain a compatible prior release. On Compose, before upgrading, run `docker tag "$(dc images -q web)" netlore-web:previous` and `docker tag "$(dc images -q worker)" netlore-worker:previous`. For rollback run `dc stop web worker`, `docker tag netlore-web:previous netlore-staging-web:latest`, `docker tag netlore-worker:previous netlore-staging-worker:latest`, then `dc up -d --no-build --force-recreate --wait worker web`. Recheck both probes. On Railway use the previous successful deployment for worker then web, or regenerate both archives with `rev` set to the compatible prior SHA and use `upload ops worker` and `upload web web`. Read the operations Dockerfile from that archive. Do not rerun an old migrator.
- On a first launch failure, close ingress and stop services. For incompatible schema or data failures, restore the **target's** verified backup into a separate loopback recovery DB and replay the latest deletion ledger before an approved cutover. Preserve the original volume. Follow the [recovery drill](release-gate.md) and [incident procedure](production-operations.md).
- Schedule daily encrypted off-host backups and deletion ledgers, missed-backup alerts and a timed restore drill. Probe both HTTPS health paths every minute from an independent authorized monitor. Alert on prolonged failures, worker heartbeat older than 90 seconds, disk pressure and recovery.
- Registration stays closed. Local SMTP capture only works in development. Production needs an approved transactional email integration, verified sender, verification and reset tests, legal sign-off and owner QA. Keep network monitoring off until isolated fetch verification.
