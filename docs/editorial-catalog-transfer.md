# Editorial catalog transfer

Transfer a reviewed public catalog from a source database into an isolated target. The export uses a read-only transaction and only published projections. Slugs are stable across environments. The file includes current content, public taxonomy, visible aliases and evidence, approved links and alternatives, and Starter Pack order. Public ratio evidence is preserved. Counts suppressed on the source remain absent.

The source account, author handles, audit history, private Library and Mutuals records, reminders, shares, sessions, drafts and operational data stay in the source database. Retain the file digest and receipts with the public evidence for provenance. Target proposals identify the authorized target staff account and go through ordinary editorial review. Match conflicts are reported and existing records are preserved. Lost & Found case history is outside this transfer.

## Export and validate

Use an approved checkout with its locked dependencies. Use an absolute path outside Git or under ignored `out/`. Load the source runtime secret through a protected environment file. A file with the same name is preserved.

```powershell
New-Item -ItemType Directory -Force .\out | Out-Null
node --env-file=.env.local --import tsx scripts/editorial-catalog.ts export .\out\editorial-catalog.json
npm run catalog:transfer -- validate .\out\editorial-catalog.json
```

Review the exported public content before copying it into an approved staging environment. The command caps exports at 8 MiB and each record group at 2,000 entries. Validation checks duplicates, category ancestry and references. An oversized or invalid manifest fails the export.

## Plan and apply on private staging

Apply the repository migrations to the target and verify its backup. Sign in to the target with an authorized Owner or Admin. Use the target origin, runtime URL and auth secret. Supply a current signed target session cookie by a secret-injection mechanism or a masked local prompt. The cookie header has the name `netlore.session_token` or `__Secure-netlore.session_token` as issued by the application. Keep the cookie out of source control, command history, receipts and chat.

```powershell
$targetEnv = Read-Host 'Absolute path of protected staging runtime env'
$catalog = (Resolve-Path .\out\editorial-catalog.json).Path
$env:NETLORE_IMPORT_COOKIE = Read-Host 'Paste the full target session cookie name=value' -MaskInput
try {
    node --env-file="$targetEnv" --import tsx scripts/editorial-catalog.ts plan "$catalog"
    if ($LASTEXITCODE -ne 0) { throw 'Catalog plan failed' }
    $digest = Read-Host 'Paste the reviewed plan digest to authorize one batch'
    node --env-file="$targetEnv" --import tsx scripts/editorial-catalog.ts apply "$catalog" "$digest" 25 |
        Set-Content -LiteralPath .\out\catalog-import-receipt.json
    if ($LASTEXITCODE -ne 0) { throw 'Catalog batch failed' }
} finally {
    Remove-Item Env:NETLORE_IMPORT_COOKIE -ErrorAction SilentlyContinue
}
```

Run plan before each batch and keep uniquely named receipts. Batches cap writes at 50 under the existing staff intake quota. Review Resource proposals in `/admin/reviews`, Fandoms in `/admin/fandoms` and Archive drafts in `/admin/archive`. After authorized publication of dependencies, replan and apply to prepare Creators, Starter Packs, association proposals and Resource alternative revisions. Review those in the corresponding staff sections. A `manual_revision` receipt means the target differs or has a competing alternative. Merge changes through the existing Resource revision flow. The process can resume from the same manifest. It never publishes records or replaces existing revisions.

Use `npm run test:postgres -- catalog` with the existing disposable control cluster procedure or `./scripts/test-postgres-local.ps1 -Suites catalog` on Windows. [Local test setup](local-development.md#verification-and-maintenance)
