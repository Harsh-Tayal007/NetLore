# Checkpoint 3B worker setup

Migration 012 adds an isolated `netlore_jobs` schema and a bounded job that recovers expired leases. Migration 013 adds observations through the separately isolated fetch service. See [resource monitoring](resource-monitoring.md) for its additional authorization requirements.

## Configure and run

Use the existing NetLore database. As the PostgreSQL administrator, provision a dedicated login and assign a distinct password at the `psql` prompt. Replace `netlore` with the actual database name.

```sql
CREATE ROLE netlore_worker LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
\password netlore_worker
GRANT CONNECT ON DATABASE netlore TO netlore_worker;
```

Set `WORKER_DATABASE_URL` in `.env.worker.local` using the `netlore_worker` login. Keep the migration URL in `.env.migrate.local`. Give the worker login no role memberships or access to other NetLore schemas. From the repo root in PowerShell, run:

```powershell
npm run db:migrate
npm run worker:grant
npm run worker:run
```

The grant step allows the worker login to execute only the queue functions listed in `worker/grant.sql`. Refresh the grants when the worker guide or a migration calls for it. On Windows, `npm run dev:worker` starts the configured local cluster if needed and runs the worker. Use `npm run dev:all` when starting Next.js at the same time. Stop the worker with Ctrl+C. `npm run dev:status` reads the latest heartbeat through the local migration connection.

Startup events distinguish missing or invalid connection configuration, login rejection, insufficient privileges, a missing queue schema and an unreachable database. They omit credentials and the raw database error. A stopped worker leaves its previous heartbeat visible until it ages to stale and offline. External uptime configuration is a separate production gate. Mutuals reminders are currently due items in the signed-in workspace and use owner-scoped database reads. The worker does not deliver reminders through email or push.

## Verify

With the worker running, use the migration role for these read-only checks:

```sql
SELECT started_at, last_seen_at, heartbeat_state FROM netlore_jobs.worker_activity ORDER BY last_seen_at DESC LIMIT 5;
SELECT kind, state, attempts, last_error_code FROM netlore_jobs.job ORDER BY run_at DESC LIMIT 5;
```

- Expect a recent heartbeat and a completed `recover_expired_leases` job. The heartbeat advances every 30 seconds while connected. A heartbeat records process activity independently of job success.
- Migration 047 makes a clean stop or recorded fatal exit visible immediately. If a process loses database access before reporting its exit, its last heartbeat becomes stale after 90 seconds and offline after 180 seconds. A database session lock allows only one updated worker per database. Use a direct connection. Refresh grants after migration 047 and stop any older worker before starting the updated binary.
- The isolated regression command is `npm run test:worker-db`. Use a fresh loopback test database and set `TEST_WORKER_DATABASE_URL` to its worker login in addition to the two existing test URLs. It tests recovery and fencing without terminating your local worker.

Schedulers coalesce missed ticks under row locks. Claims lease jobs for 60 seconds, and two jobs can run concurrently per worker process. The sweep handles up to 50 expired leases per execution. Failed attempts use bounded exponential backoff with jitter. Exhausted attempts remain inspectable as dead jobs. This checkpoint retains queue history for inspection.

After migration 015, owners and admins can open **Admin → Operations** with an authenticated staff session. The page shows the most recent heartbeats and recorded work, exact queue counts, and dead jobs. A retry is audited, and an observation retry still requires current publication approval, a verified fetch worker, and the host cooldown.

Migration 017 adds per-hop monitoring approval records. Restart the worker after refreshing its grants. The **Network tools** row reports whether the public lookup gate is enabled and receiving verified inspections. See [network tools setup](fetch-isolation.md#network-tools) for Linux verification and rollback.
