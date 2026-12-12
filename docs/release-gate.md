# Public release candidate

Any public release requires an explicit owner decision and evidence for the gates below. The release candidate keeps public registration closed. Hosting and external monitoring are unconfigured. [Current decision](release-candidate.md) · [Owner QA matrix](release-qa.md) · [Staging rehearsal](production-deployment.md) · [Security coverage](production-security.md) · [Legal review](production-legal-review.md)

## Owner approval

| Gate | Evidence required before public access |
| --- | --- |
| Legal and content operations | Approve the production privacy notice, terms, rights and appeal contact, jurisdiction, moderation responsibilities, and retention windows. The in-app notices are for local evaluation. Establish a contact accessible to people without a NetLore account. |
| Hosting and budget | Choose and approve the host, region, monthly cost ceiling, TLS termination, trusted ingress, and connection limits. Keep PostgreSQL on a private interface and `npm run start` on loopback behind the approved ingress. |
| Email | Approve a delivery configuration and verify actual receipt, expiry, one-time codes, recovery, and suppression of sensitive logs before opening public registration. Local SMTP capture is the only built-in configuration for this checkpoint. |
| Rate limits and security | Validate ingress limits, forwarding headers, cookie security, and advisories against the deployed versions. The app uses an untrusted-IP-independent global and per-subject budget. Size that budget against expected traffic. |
| Backup and retention | Approve retention, recovery time and point objectives, encrypted storage and key ownership, restricted deletion-ledger storage, and a completed logical restore drill. |
| External monitoring | From a separate machine or approved monitor, check both health URLs, test alert delivery with a controlled failure, and assign an on-call recipient. A local check does not prove external reachability. |
| Acceptance | Record owner review, approved values, check dates, evidence, and rollback owner before allowing public traffic. |

## Release stages

1. **Local candidate.** Run the owner matrix with localhost accounts and capture inbox. Keep the existing development server and database private.
2. **Private staging.** Rehearse on isolated storage and restrict network access. Require working recovery, rollback and operator alerts before advancing.
3. **Invite-only testing.** Use authorized, pre-provisioned participants on the private environment. The candidate has closed production registration and provides no invitation workflow.
4. **Limited public release.** Requires the owner’s written approval, the public access gates and a clear operational rollback plan. Verify the approved editorial content inventory first.
5. **General availability.** Review capacity and support readiness. Verify actual email delivery, verification and recovery before allowing public registration.

## Recovery and erasure

For password recovery, use the configured same-origin link from the local capture inbox. Reset revokes existing sessions. Keep recovery codes offline. Use a code during sign-in to reach Account security and verify a replacement authenticator. Staff access uses the live session and database role. If the last owner loses every factor and recovery code, keep staff access locked and recover a trusted authenticator backup. A separate signed-in owner can appoint a replacement when available.

Account export and deletion require a TOTP code verified within five minutes. Export includes the profile, library, submissions, reviews, reports, votes, contributor activity, rights requests and credits, subject to the archive cap. Credentials and session tokens stay out of the archive. Deletion removes sign-in data and private library rows, strips account attribution from retained editorial history, and records an opaque deletion identifier. Security audit records and approved editorial revisions have a distinct retention policy. The final owner must transfer ownership before deletion. Use **Rights requests** for content removal or appeals involving published entries.

Agree on production retention and operator access before public traffic. Keep backups and the deletion ledger encrypted and access-restricted. Keep a recent ledger independently of database backups so an older restore cannot reintroduce previously deleted accounts. The local archive cap is 15 MiB and 5,000 records per activity list. The owner must establish an assisted full-export procedure for accounts above those limits before public release.

## Logical restore drill

Use matching PostgreSQL client tools. Run the drill on disposable data, with a test account and private bookmark already present before the dump. Source and restore databases must be separate, and the restore stays disconnected from the live app. Use the cluster administrator for a complete dump of forced-RLS tables and restore ownership and grants. Use a protected prompt or PostgreSQL password file. Keep credentials off command lines and keep the backup folder outside the repository.

For scheduled or manual operations, set `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and a restricted `PGPASSFILE`. Set `NETLORE_PG_BIN` if the matching tools are not on PATH. From a trusted operator environment with private database access, run `npm run db:backup -- create <restricted-existing-directory>`. This writes a timestamped directory and publishes it only after validating the archive and checksum. Verify a copy with `npm run db:backup -- verify <timestamped-directory>`. An interrupted run leaves an `.incomplete` directory. Keep verified backup directories and the independent ledger encrypted and off host. Schedule the create and replication commands in your OS scheduler. Retain the auditable number and age of verified copies approved by the owner, and remove only specific expired copies after confirming a newer off-host copy can be restored.

On Windows, rehearse with disposable data using the command below. On Linux, the backup script uses native PostgreSQL tools over a private connection. For Compose, use a trusted client on the private database network.

```powershell
.\scripts\test-postgres-local.ps1 -ClientBin <matching-tools> -Suites production
```

```powershell
$backup = Join-Path $env:LOCALAPPDATA 'NetLore-Recovery\netlore.dump'
$ledger = Join-Path $env:LOCALAPPDATA 'NetLore-Recovery\deletions.json'
$source = 'netlore_test_release'
$restore = 'netlore_restore_drill'
pg_dump --host 127.0.0.1 --username postgres --password --format=custom --file $backup $source
```

Before restoring, create a new empty database named `$restore`, owned by `netlore_migrator`. Revoke CONNECT from PUBLIC and grant CONNECT to `netlore_runtime`. Ensure both named roles exist. Delete the disposable account in the source after the dump so the drill exercises replay. Point `MIGRATION_DATABASE_URL` for the command process at the loopback source and export to a new ledger path.

```powershell
npm run db:deletions -- export $ledger
pg_restore --host 127.0.0.1 --username postgres --password --exit-on-error --single-transaction --dbname $restore $backup
```

Confirm the test account exists in the restored database. Switch the command process's `MIGRATION_DATABASE_URL` to the `netlore_migrator` connection for `$restore` and replay.

```powershell
npm run db:deletions -- replay $ledger
```

Verify the account, sessions and bookmarks are gone. Confirm an unrelated account still exists, runtime access is scoped, and the migration history is current. Record elapsed recovery time and the backup date. If replay would remove the final owner, keep the restore isolated until another authorized owner can be established. Do not replay against the application database.

## External check

On a different machine, probe the approved HTTPS origin on a schedule and escalate failed or missing checks. Both endpoints should return HTTP 200 with `{"status":"ok"}` when healthy. Stop or isolate the disposable service to test the alert. The public readiness response exposes only a status.

```powershell
$origin = Read-Host 'Approved HTTPS origin'
foreach ($path in @('/api/health/live', '/api/health/ready')) {
    $result = Invoke-WebRequest -Uri ($origin.TrimEnd('/') + $path) -MaximumRedirection 0 -TimeoutSec 10
    if ($result.StatusCode -ne 200 -or ($result.Content | ConvertFrom-Json).status -ne 'ok') {
        throw "Health check failed for $path"
    }
}
```
