# Production operations

| Symptom | First checks and recovery |
| --- | --- |
| Web unavailable | Check ingress TLS and the two health endpoints. Inspect `docker compose -f deploy/compose.yaml ps` and `logs --tail=100 web proxy`. Restore the previous known web image if compatible with the current schema. |
| Liveness passes and readiness fails | Check database authentication, applied migrations and Admin → Operations. If worker readiness is required, confirm a heartbeat within 90 seconds. Check the worker service logs for structured event codes. |
| Worker or monitoring backlog | Inspect recent/stale workers, expired leases, queued and dead jobs in Operations. Retry eligible jobs through the staff workflow. Disable isolated-fetch features if the egress boundary fails. |
| Disk pressure or backup failure | Check filesystem and database storage, the last verified backup and the off-host encrypted copy. Unfinished backups end with `.incomplete`. Keep valuable app data and editorial history intact. |
| Failed migration | Keep the failed release out of rotation. Review the failed migration and its transaction, then use a forward corrective change. Verify any application rollback against the actual applied schema. |
| Login or integrity incident | Verify the approved origin, Secure cookie behavior and role revocation. For suspected exposure, restrict affected access, preserve relevant restricted logs, contact the operator and follow the approved incident-response and notification procedure. Avoid copying private data into tickets. |

Use deployment revision tags and UTC timestamps when recording incidents. Keep access logs restricted and avoid logging private request URLs, credentials, cookie headers, request bodies, or export payloads. Public checks intentionally expose only status. Track error rates, response times and disk headroom from an independent approved monitor, and verify alert delivery with an isolated outage drill.

For the [release-candidate decision](release-candidate.md), record who received a readiness failure alert and its recovery notification, who received a backup failure alert, and the off-host restore source, checksum, encryption and actual elapsed time. Agree on the maximum acceptable age of recovered data and restore duration. Rehearse with an interrupted isolated dependency or backup job and record recovery evidence before approving production.

## Retention review

Auth budget writes already remove expired budget buckets in bounded batches. The worker recovers expired leases and keeps terminal jobs visible to staff. Session expiry, extension credential expiry and stale import rejection are separate from physical deletion. Use read-only counts in the restricted operator session before approving a cleanup window.

```sql
SELECT count(*) FROM public.auth_session WHERE expires_at < now();
SELECT count(*) FROM public.import_batch WHERE state = 'previewed' AND expires_at < now();
SELECT count(*) FROM netlore_extension.grant WHERE revoked_at IS NOT NULL OR expires_at < now();
SELECT count(*) FROM netlore_jobs.job WHERE state IN ('done', 'dead') AND finished_at < now() - interval '90 days';
```

The 90-day query estimates job history volume. Confirm retention and legal holds before approving removal. Apply bounded batches only to approved disposable rows. Keep committed imports, editorial history, audit evidence and current workspace data.

## Windows development files

The [disposable database runner](../scripts/test-postgres-local.ps1) defaults to the repository's ignored `out` directory. `-WorkRoot` can point to an approved directory on another drive. The runner stops only its own cluster and prints its exact path. To free disk space, verify that the path is a generated `phase7-pg-<id>` directory under your chosen test root, confirm `pg_ctl status -D <path>\data` reports stopped, and preview removal with `Remove-Item -LiteralPath <verified-directory> -Recurse -WhatIf`. Remove the `-WhatIf` flag only after reviewing the path. Keep the working `NetLore\local-dev\data` directory and system or Codex caches out of this cleanup.
