# Private staging on Vercel Hobby and Neon Free

Use only for personal, noncommercial QA. Keep both projects private. Stop if asked for payment, a paid trial, an organization upgrade, or a protection exception. A hosted rehearsal is still required. No VPS, domain, background server or external job service is needed.

## 1. Secure two empty projects first

1. Sign up at [Vercel](https://vercel.com/signup) with the personal GitHub owner of the private repository. Select **Hobby**. [Private organization repositories are ineligible](https://vercel.com/docs/git). Confirm the commit author is linked to this account.
2. From an empty directory, use PowerShell 7 and [project create](https://vercel.com/docs/cli/project). These commands create empty projects without deploying source. Choose your personal Hobby scope. Use unique names if necessary.

~~~powershell
npx vercel login
npx vercel project create netlore-private-web
npx vercel project create netlore-private-jobs
~~~

3. In **each** project, Settings → Deployment Protection → Vercel Authentication → [All Deployments](https://vercel.com/docs/deployment-protection). Save. Standard Protection leaves the production domain exposed. Remove shareable links, bypasses and exclusions. Check protection before linking Git or adding secrets. No public test routes.
4. Set Node **22.x** on both projects, verify the supplied patch meets the repository baseline (22.24.0+), enable Fluid compute and system environment variables. Use a common region close to Neon. Use only the **Production** environment on these private projects. Preview and development receive no secrets. Keep the Git connection disconnected for now.

## 2. Set up the staging database

Sign up at [Neon](https://console.neon.tech/) on **Free**. Create an empty project with PostgreSQL 17. Use the primary branch, smallest available compute (0.25 CU) and five-minute autosuspend. Do not import a database or install an integration that injects an admin URL. In **Connect** disable pooling. Record the direct hostname and default admin name. Install no server locally. Use PostgreSQL 17 client tools on PATH.

In a clean PowerShell 7 operator shell, use verified TLS. The password prompt is for the new Neon admin. Do not paste credentials in a query history, chat or command line.

~~~powershell
$env:PGHOST = Read-Host 'Neon direct host only'
if ($env:PGHOST -notmatch '^[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$' -or $env:PGHOST -match '-pooler\.') { throw 'Expected direct Neon endpoint' }
$env:PGPORT = '5432'
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = 'system'
$admin = Read-Host 'Neon project admin role'
psql -X -W -U $admin -d neondb -v ON_ERROR_STOP=1
~~~

Create restricted [SQL roles](https://neon.com/docs/manage/roles) in psql. Dashboard-created roles receive elevated membership. Neon rejects psql's hashed password command. These initial random passwords are disposable and cannot log in.

~~~sql
SELECT gen_random_uuid() AS m, gen_random_uuid() AS r, gen_random_uuid() AS w \gset
CREATE ROLE netlore_migrator NOLOGIN PASSWORD :'m';
CREATE ROLE netlore_runtime NOLOGIN PASSWORD :'r';
CREATE ROLE netlore_worker NOLOGIN PASSWORD :'w';
\q
~~~

In Neon **Roles & Databases → Roles**, reset the password of each of those three roles individually. Store each generated value in a password manager. Reconnect with the same admin psql command and run the following.

~~~sql
ALTER ROLE netlore_migrator LOGIN;
ALTER ROLE netlore_runtime LOGIN;
ALTER ROLE netlore_worker LOGIN;
ALTER ROLE netlore_runtime SET statement_timeout = '5s';
GRANT netlore_migrator TO CURRENT_USER WITH SET TRUE;
CREATE DATABASE netlore OWNER netlore_migrator;
REVOKE CONNECT, TEMPORARY ON DATABASE netlore FROM PUBLIC;
GRANT CONNECT ON DATABASE netlore TO netlore_runtime, netlore_worker, CURRENT_USER;
\q
~~~

The grant goes **to the operator**. Never grant the three application roles membership in another role. Verify the database owner and all three roles before proceeding. Connect as the migrator.

~~~powershell
psql -X -W -U netlore_migrator -d netlore -v ON_ERROR_STOP=1
~~~

~~~sql
SELECT current_database(), current_user, pg_get_userbyid(datdba) AS owner
FROM pg_database WHERE datname=current_database();
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls,
  EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid) AS has_membership
FROM pg_roles r WHERE rolname IN ('netlore_migrator','netlore_runtime','netlore_worker');
SELECT name FROM pg_available_extensions WHERE name='pg_trgm';
\q
~~~

Expect netlore, migrator as login and owner, three rows with every boolean false and [pg_trgm](https://neon.com/docs/extensions/pg_trgm). Stop if privileges or ownership differ.

## 3. Migrate once from the operator checkout

Use a new checkout at the approved SHA, separate from development. Use Node 22.24.0+ on 22.x and npm 11.6.1. Never run dev:all against Neon. Build URLs with the actual role, encoded password and endpoint from Neon Connect. Keep only the exact query `?sslmode=verify-full`. Use direct hosts for migrations, worker locks and operator catalog work. The [transaction pooler](https://neon.com/docs/connect/connection-pooling) host contains `-pooler.` and is for web. Do not put a password in an environment file inside Git.

~~~powershell
git clone https://github.com/Harsh-Tayal007/NetLore.git NetLore-staging
Set-Location NetLore-staging
git checkout --detach (Read-Host 'Approved Git SHA')
npm ci
function Read-StagingUrl($role, $endpoint) {
  $pw = Read-Host "$role password" -MaskInput
  "postgresql://$role" + ':' + [uri]::EscapeDataString($pw) + "@${endpoint}:5432/netlore?sslmode=verify-full"
}
$env:MIGRATION_DATABASE_URL = Read-StagingUrl netlore_migrator $env:PGHOST
$env:NETLORE_WORKER_MODE = 'scheduled'
node --import tsx scripts/migrate.ts
if ($LASTEXITCODE) { throw 'Migration failed' }
node --import tsx scripts/grant-worker.ts
if ($LASTEXITCODE) { throw 'Worker grants failed' }
node --import tsx scripts/migrate.ts
if ($LASTEXITCODE) { throw 'Checksum check failed' }
Remove-Item Env:MIGRATION_DATABASE_URL
~~~

Expect migrations 001–050 and then “Database migrations are current.” Re-running verifies checksums. The scheduled grant removes persistent monitor permissions on this dedicated target. Use the normal grant with the mode unset on VPS only. Do not run migrations at build, request or function startup.

As migrator using the previous psql command, check the following.

~~~sql
SELECT count(*) FROM public.netlore_migration;
SELECT extname FROM pg_extension WHERE extname='pg_trgm';
SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid='public.bookmark'::regclass;
SELECT has_function_privilege('netlore_worker','netlore_jobs.start_schedule(uuid,timestamptz)','EXECUTE'),
       has_function_privilege('netlore_worker','netlore_jobs.claim_monitor(uuid)','EXECUTE'),
       has_table_privilege('netlore_worker','public.bookmark','SELECT'),
       has_schema_privilege('netlore_runtime','netlore_jobs','USAGE');
\q
~~~

Expect 50, pg_trgm, true/true, then true/false/false/false. Verify `SHOW statement_timeout;` as the pooled runtime login returns 5s. The app uses transaction-local owner context and at most three pooled connections per warm instance.

## 4. Provision one fresh staging Owner

Use only the clean clone, logged out of local development. Registration is loopback-only for this step. Create a **new** staging identity. Never reuse development cookies or copy a user table.

~~~powershell
$runtimeDirect = Read-StagingUrl netlore_runtime $env:PGHOST
$env:DATABASE_URL = $runtimeDirect.Replace($env:PGHOST, ($env:PGHOST -replace '^([^.]+)\.', '$1-pooler.'))
$env:APP_ORIGIN = 'http://127.0.0.1:3107'
$env:BETTER_AUTH_URL = $env:APP_ORIGIN
$env:BETTER_AUTH_SECRET = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:LOCAL_AUTH_ENABLED = 'true'
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3107
~~~

In a separate browser profile open `http://127.0.0.1:3107/register`, create just the staging Owner and copy the exact generated handle from Account. Sign out. Stop the process with Ctrl+C. Clear the temporary secret and disable signup.

~~~powershell
$env:LOCAL_AUTH_ENABLED = 'false'
Remove-Item Env:BETTER_AUTH_SECRET
psql -X -W -U netlore_migrator -d netlore -v ON_ERROR_STOP=1
~~~

Use the existing audited single-owner function on this **fresh staging database only**. The local bootstrap CLI remains loopback restricted. Confirm there is exactly one expected handle before executing the last statement.

~~~sql
SELECT handle FROM public.app_user;
\prompt 'Exact staging handle: ' target
SELECT public.platform_bootstrap_owner(:'target',gen_random_uuid());
\q
~~~

Expect `ok`. Stop on any other result. Do not insert roles by hand.

## 5. Configure and deploy privately

In both Vercel projects enable **Automatically expose System Environment Variables**, including `VERCEL=1` and `VERCEL_ENV=production`. Set the following manually for **Production only**. Use the actual stable web **Domains** hostname, never a preview or commit URL. If the alias is not assigned yet, reserve it first. Create a fresh 32-byte random hex auth secret in your password manager. Build and runtime share the same canonical HTTPS origin. Do not place secrets in `NEXT_PUBLIC_*`, Git, logs or browser code.

| Project | Settings → Build and Deployment | Settings → Environment Variables |
| --- | --- | --- |
| netlore-private-jobs | Root Directory `worker`, framework Other, [include files outside root](https://vercel.com/docs/builds/configure-a-build). The nested vercel.json installs from the parent, serves only `static` and binds the private function. | `WORKER_DATABASE_URL=postgresql://netlore_worker:<encoded-password>@<direct-host>:5432/netlore?sslmode=verify-full`, `NETLORE_WORKER_MODE=scheduled`, `NETLORE_NETWORK_TOOLS_ENABLED=0`, `NETLORE_FETCH_EGRESS_VERIFIED=0` |
| netlore-private-web | Repository root, Next.js, `npm ci`, `npm run build:production`. Vercel manages startup. | `DATABASE_URL=postgresql://netlore_runtime:<encoded-password>@<pooled-host>:5432/netlore?sslmode=verify-full`, `APP_ORIGIN=https://<web-alias>.vercel.app`, `BETTER_AUTH_URL` identical with no trailing slash, `BETTER_AUTH_SECRET`, `NETLORE_CONTACT_EMAIL` (approved public contact), `LOCAL_AUTH_ENABLED=false`, `NETLORE_WORKER_MODE=scheduled`, `NETLORE_REQUIRE_WORKER=1`, `NETLORE_NETWORK_TOOLS_ENABLED=0`, `NETLORE_FETCH_EGRESS_VERIFIED=0` |

Leave SMTP, extension origin, fetch tokens and migration credentials unset on both. Never share web credentials with jobs or worker credentials with web. No cross-project environment group.

1. After confirming protection, in jobs → Settings → Git connect only `Harsh-Tayal007/NetLore` on personal GitHub. Set production branch `main`. Deploy the approved green SHA via **Deployments → Create Deployment** if Git did not already deploy it. Keep production gated for later changes, especially SQL upgrades. Check **Schedules** for `maintenance`, private function `api/maintenance`, hourly UTC. Never expose a path with the same handler. Confirm it has no public URL. Run once via Schedules or wait for the first tick. Check run history for 200. Stop on any failure.
2. Repeat for web on the same SHA. From a signed-out private window, verify Vercel denies the production alias and deployment URL before the application is visible. In an authorized window check `/api/health/live` and `/api/health/ready`, sign in and open `/admin/operations`. Require a successful run before accepting readiness. Check the next unattended run too. Verify sign-out, closed registration, a Server Action and a published PNG after content review. If protection fails, disable access immediately and rotate affected credentials.

## 6. Back up staging and transfer the public manifest

Before import and upgrades, take a Neon restore point if available and an encrypted off-host native backup. Use the **Neon staging** operator with verified full backup privileges over the direct endpoint, an encrypted local folder outside the repository, restricted ACLs and matching PG17 tools. Never transfer the development dump. Forced RLS may block a role without full backup access. Stop on any pg_dump error. Never disable RLS or grant BYPASSRLS to application roles.

~~~powershell
$env:PGDATABASE = 'netlore'
$env:PGUSER = $admin
$backupRoot = Read-Host 'Existing restricted encrypted backup directory'
$env:PGPASSWORD = Read-Host 'Staging backup operator password' -MaskInput
try {
  node scripts/database-backup.mjs create "$backupRoot"
  if ($LASTEXITCODE) { throw 'Stop before import' }
} finally { Remove-Item Env:PGPASSWORD }
~~~

The helper checks SHA-256 and archive catalog. Rehearse a restore separately. If a managed dump cannot be verified, retain the public manifest and pause stateful testing until recovery is proven.

Use only the approved `editorial-catalog.json` in the private local bundle. In the operator checkout, authenticate with the **new staging session**. Do not use a Vercel protection cookie. The CLI uses a direct runtime connection for its longer transaction. The browser continues to use the pooled connection.

~~~powershell
$catalog = Join-Path $env:LOCALAPPDATA 'NetLore\staging-e142f71-20261213T132736Z\catalog\editorial-catalog.json'
$catalogHash = ((Get-Content -Raw "$catalog.sha256") -split '\s+')[0]
if ((Get-FileHash $catalog).Hash -ne $catalogHash) { throw 'Wrong manifest' }
node --import tsx scripts/editorial-catalog.ts validate "$catalog"
if ($LASTEXITCODE) { throw 'Invalid manifest' }
$env:NODE_ENV = 'production'
$env:APP_ORIGIN = Read-Host 'Exact protected web HTTPS origin'
$env:BETTER_AUTH_URL = $env:APP_ORIGIN
$env:BETTER_AUTH_SECRET = Read-Host 'Staging auth secret' -MaskInput
$env:DATABASE_URL = $runtimeDirect
$env:NETLORE_IMPORT_COOKIE = Read-Host 'Staging __Secure-netlore.session_token=name-value pair (paste name=value)' -MaskInput
try {
  node --import tsx scripts/editorial-catalog.ts plan "$catalog"
  if ($LASTEXITCODE) { throw 'Stop and check the target session' }
  $digest = Read-Host 'Review plan and enter its digest for one batch, or Enter to stop'
  if ($digest -eq 'b7180ee07500f164e4a78da02ab11b2f0caced7c7e33ab04b7747667d67ec63e') {
    node --import tsx scripts/editorial-catalog.ts apply "$catalog" "$digest" 25
    if ($LASTEXITCODE) { throw 'Replan after checking the error' }
  }
} finally {
  Remove-Item Env:NETLORE_IMPORT_COOKIE, Env:BETTER_AUTH_SECRET
}
~~~

Apply prepares drafts and taxonomy. Review manually in `/admin/content?view=review`. Start with Resources, Fandoms and Archive. Replan and repeat approved batches for Creators, Fandom links, alternatives and then Starter Packs. Respect quotas, resolve conflicts in the editor and inspect [transfer receipts](editorial-catalog-transfer.md). Compare the final public export with 113 Resources, 20 Fandoms, 30 Archive entries, 50 Creators and 15 Packs (228). Also check categories, tags, links and alternatives. Sign out and close the operator shell. No development accounts, sessions, bookmarks, Mutuals, private shares or drafts are in this transfer.

## 7. Limits, acceptance and rollback

- [Hobby](https://vercel.com/docs/plans/hobby) includes 1 million function invocations and 1 million CDN requests, 4 active CPU hours, 360 GB-hours provisioned memory, 100 GB fast transfer and 10 GB origin transfer. [Build limits](https://vercel.com/docs/limits) include one concurrent deployment, 100 deployments/day and 45 minutes each. Estimate two builds per release, 3–8 minutes total at low load. Check actual build duration and dashboard usage. Do not run frequent automated probes.
- [Schedules limits](https://vercel.com/docs/schedules/limits) include 5,000 runs per billing period including manual runs. One [private trigger](https://vercel.com/docs/schedules/handle-runs) gives at most 744 normal hourly ticks in 31 days. Hobby's minimum interval and delivery jitter are both 15 minutes. Example monthly QA with 5,000 web calls at 100 ms CPU and 1 s elapsed each, plus 744 runs at 250 ms CPU and 5 s elapsed each, totals about 0.19 CPU hours and 4.85 GB-hours at 2 GB. At 100 KB per web response estimate 0.5 GB origin traffic plus static assets. Measure cold starts and PNG costs.
- [Neon Free](https://neon.com/pricing) lists 100 CU-hours per project per month, 1 GB storage, 5 GB monthly network transfer and up to six hours or 1 GB of change history. Check actual dashboard limits first. The full local database measured 18.1 MiB. Budget 20–50 MiB initially for staging, then measure `SELECT pg_database_size(current_database());`. At 0.25 CU, five minutes awake plus five seconds per hourly run costs about 15.8 CU-hours/month. Another 40 active hours adds 10 CU-hours. At 50 KB from PostgreSQL per web call plus 10 KB per tick, estimate 0.26 GB before backups. Daily 20 MB dumps add 0.62 GB. Keep backups encrypted with limited retention and test restore. These are estimates. An always-awake 0.25 CU database consumes 186 CU-hours in 31 days. Observe scale-to-zero between runs, close SQL consoles, avoid polling, stop testing well before caps. An hourly schedule leaves about 40 minutes or more asleep between normal isolated ticks. Quota exhaustion can suspend service.
- The [Node function](https://vercel.com/docs/functions/limitations) uses one direct connection, a 60 s cap, 30 s claim window, 4 s SQL timeout and at most eight sequential claims. The persistent-worker lock excludes overlaps. A tick watermark ignores redelivery, and existing atomic lease, retry and recovery logic handles interrupted work on later ticks. A handler error returns 503. Review failed runs in Vercel even if the function failed before reaching PostgreSQL. Readiness fails on missing or old success (90 min), latest recorded failure, abandoned run or dead maintenance job. Late work may wait another hour. Sessions, extension grants and share expiry remain checked on access. Mutual reminders appear on the owner's next read. There is no timed push, general purge, network monitoring or email guarantee. [Daily Cron](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) cannot meet this cadence. [Daemons](https://vercel.com/docs/daemons) risk continuous polling and [Queues](https://vercel.com/docs/queues) would duplicate the PostgreSQL queue. If private Schedules beta is unavailable, pause the rehearsal.
- [Node 22](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) runs Next.js handlers and Server Actions. Library request and buffered export caps are 4 MiB on Vercel to stay under 4.5 MB. Self-hosted retains 5 MiB. No persistent filesystem writes are required. Share cards use traced local wordmarks and IBM Plex Sans with disposable font cache. Verify PNG text, especially non-Latin titles, on hosted Linux. The PWA caches only static assets and offline fallback. Credential-free asset loads can fail behind protection. Keep the extension disabled because its separate requests may be blocked. Do not add bypasses. Real transactional email, signup, recovery, public launch and always-on monitoring remain out of scope.
- Before changes, pause Git deployments and the schedule, drain writers, record the last green pair and verify recovery. Run the controlled upgrade, refresh grants, then deploy matching jobs and web versions. On failure keep ingress protected, stop writes and suspend schedules. Roll back both projects to the last schema-compatible deployments. For incompatible schema changes, restore into a separate approved branch or clean target within free capacity, verify checksums, grants and counts, switch both sets of URLs and redeploy. Never reset the source database. Verify the schedule, readiness, auth and access isolation again. Keep the [persistent Compose path](production-deployment.md) separate.
