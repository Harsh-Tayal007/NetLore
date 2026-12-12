# Checkpoint 3C resource monitoring

Apply migrations and refresh the dedicated worker grants before deploying the new worker. If a worker is already running, restart it to load the new code.

```powershell
npm run db:migrate
npm run worker:grant
npm run worker:run
```

## Live gate

Windows runs queue maintenance. For live observations, first complete the Linux network checks in [fetch isolation](fetch-isolation.md), rebuild the fetch service, and configure the Linux worker with `NETLORE_FETCH_EGRESS_VERIFIED=1` and the service's private `NETLORE_FETCH_TOKEN`. Keep those settings in the worker environment. The worker must receive an authenticated readiness reply on the private socket. The web process only reads observations and submits authorized requests to PostgreSQL.

An operator must review access rules and robots policy for each exact published URL before allowing it for monitoring. Approval belongs to the current published revision, expires within seven days, and requires fresh review after a publication change. Use the migration owner to approve or renew an eligible revision. The example selects a published slug without accepting a URL from the application.

```sql
INSERT INTO netlore_jobs.monitor_permission(resource_id, revision, expires_at)
SELECT id, revision, clock_timestamp() + interval '7 days'
FROM public.directory_resource WHERE slug = 'your-reviewed-resource'
ON CONFLICT (resource_id, revision) DO UPDATE
SET approved_at = EXCLUDED.approved_at, expires_at = EXCLUDED.expires_at;
```

## Expected behavior

- Public pages show **Unknown** before a status is established. A staff owner or admin with an active session can request an audited recheck for a currently approved revision while the isolated service is ready. On Windows the manual control shows that live checks are unavailable.
- The scheduler checks approved resources about every 12 hours with jitter. Manual and scheduled submissions share a host cooldown of 15 minutes. Availability uses the initial response. When [network tools](fetch-isolation.md#network-tools) are enabled, the worker may continue a trace through separately approved destinations. HTTP 403 and 429 indicate limited access. Three consistent observations spanning at least 24 hours are required for a durable status change.
- A new publication revision starts with its own Unknown status. Hidden or redacted resources disappear from the public availability projection. Public history shows up to 12 recent observations within 90 days. This checkpoint leaves database retention and deletion operations to the existing owner review process.
- Roll back operationally by stopping the worker or clearing its live settings. Migration 013 is additive to existing resource data.
