# Initial editorial content review

These manifests are drafts for owner review. Public records still require the existing editorial review workflow.

| Manifest | Drafts | Source review |
| --- | ---: | --- |
| [Resources](resources.json) | 111 | 108 source-checked, 3 unverified |
| [Fandoms](fandoms.json) | 20 | 20 source-checked. Reuse published Gintama and prepare the other 19 as new drafts |
| [Creators](creators.json) | 50 | 50 source-checked public website references. Profiles identify franchise listings, official projects and independent communities |
| [Archive](archive.json) | 30 | 30 source-checked |
| [Starter Packs](packs.json) | 15 | All use checked sources. Publication still depends on the referenced records |
| [Taxonomy](taxonomy.json) | 3 kinds | Compare directory categories, fandom categories and tags during editorial preparation |

Source checks dated December 10, 2026 used public publisher, project and institutional pages, or public search evidence that identifies the specific source. The date is the source review date, not the historical event date. Unverified rows use a null check date and need source review before submission. Verification applies to title, account or source identity and the stated editorial observation. It makes no claim about uptime, completeness, endorsement, popularity or permission to redistribute artwork. Archive dates carry their own precision and origin remains unknown where the evidence only documents later circulation. Leave Insane Ratios and Lost & Found empty until a genuine observation or recovery request is available.

## Dry runs

From the repository root in PowerShell:

```powershell
npm run content:prepare -- validate
npm run content:prepare -- plan
npm run content:prepare -- plan local
```

`plan local` reads only published catalog projections through the configured loopback runtime role in a read-only transaction. The first two commands work offline. Planning validates schemas, URLs, slugs, aliases, evidence dates, taxonomy, account uniqueness and declared dependencies. The authenticated importer plan separately checks draft and reserved identities that are absent from the published catalog.

The published catalog comparison found four resource reuses and published Gintama. Live drafts, conflict checks and dependency status are covered by the authenticated bulk plan.

## Bulk draft onboarding

Owners and administrators can import directly from **Admin → Content Studio → Import**. Apply migration 043, then set `NETLORE_EDITORIAL_BACKUP_DIR` to the verified timestamped backup directory and set `NETLORE_PG_BIN` if the PostgreSQL tools are outside PATH. Restart the development server after changing its environment. The browser form uses your live staff session. Choose a selection, set a limit up to 50, and confirm draft creation. The database allows six staff import batches per hour per owner or administrator. Ordinary contributions keep their existing limit.

In **Content Studio → Dependencies**, choose **Process all eligible dependencies** and confirm the summary. The action includes source-checked prerequisite Resources such as MyAnimeList and uses the same 50-record batches and staff quota. It refreshes eligibility after each commit and reports what was created, failed, or still needs attention. Reopen the plan to resume an interrupted run, then use **Review imported drafts**. Manual revisions have a **Propose an edit** link.

Use **Review drafts by batch** or follow **Review import batch** from the existing module queues. Search the selected manifest, choose a module, and inspect the evidence. Select eligible drafts and confirm publication. First publication records an automatic audit reason. Expand **Add an editorial note** to add private context. When a routine change only adds the first alternatives to revision 1, NetLore also supplies the review reason automatically. Other Resource revisions require a reason. High-risk Resource revisions and ratios use individual review. In Trusted mode the Owner or an Admin can publish eligible routine drafts. Independent mode requires a different authorized reviewer.

Sign in as a local owner or admin. Use the same loopback host, port and database in `.env.local` and `.env.migrate.local`, with the appropriate runtime and migration logins. The importer checks the full SQL migration history. Keep the session cookie and PostgreSQL credentials off the command line and out of logs.

```powershell
$env:NETLORE_IMPORT_COOKIE = Read-Host -MaskInput 'Local owner/admin session cookie (netlore.session_token=value)'
try {
    npm run content:import -- plan all
} finally {
    Remove-Item Env:NETLORE_IMPORT_COOKIE
}
```

Create and verify a fresh backup of the same development database using the [backup runbook](../../release-gate.md#logical-restore-drill). Use a private directory outside the repository. Run the block below in the same PowerShell window. When prompted, enter the timestamped backup folder that contains `database.dump` and `manifest.json`. Set `NETLORE_PG_BIN` to the path of the matching client tools if needed. Review the full dry run before applying. The optional `.env.editorial-import.local` notice is expected when the session comes from the prompt.

```powershell
$backup = (Resolve-Path -LiteralPath (Read-Host 'Full path to the verified backup folder') -ErrorAction Stop).Path
$env:NETLORE_IMPORT_COOKIE = Read-Host -MaskInput 'Local owner/admin session cookie (netlore.session_token=value)'
try {
    npm run db:backup -- verify "$backup"
    if ($LASTEXITCODE -ne 0) { throw 'Backup verification failed.' }
    npm run content:import -- apply foundation "$backup" 25
    # Once the required targets are published:
    npm run content:import -- apply dependencies "$backup" 25
} finally {
    Remove-Item Env:NETLORE_IMPORT_COOKIE
}
```

Each apply verifies the backup and reruns the complete plan. It attempts up to the requested number of new records per transaction. Selection can be `foundation`, `dependencies`, `all`, or one of `taxonomy`, `resources`, `fandoms`, `archive`, `creators`, `packs`, `associations` or `alternatives`. Rerun the same selection to resume. Retain the timestamped plan and apply receipts in a private folder for the batch record. Reuse matching records, investigate conflicts in their editorial queue and resume after publication or when the existing submission limit resets.

For the dedicated staff quota in the CLI, use `npm run content:import -- apply-staff resources "$backup" 50 $batchId`. Set `$batchId` to the batch ID returned by `plan all`. Run `apply-staff dependencies` with the same arguments once targets are available. The batch ID explicitly confirms the manifest version.

### Authorize an importer running in a separate terminal

Sign in at your configured loopback origin and confirm you can open `/admin/content-onboarding`. In browser developer tools, open the Cookies storage for that origin and copy the value of `netlore.session_token`. Run these PowerShell commands from the repository root to put the session in the importer's Git-ignored file. The file's Windows access list grants access to your account.

```powershell
$cookieFile = Join-Path (Get-Location) '.env.editorial-import.local'
if (Test-Path -LiteralPath $cookieFile) { throw 'The local importer credential file already exists.' }
New-Item -ItemType File -Path $cookieFile | Out-Null
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
icacls.exe $cookieFile /inheritance:r /grant:r ('*' + $sid + ':F') | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the credential file.' }
[IO.File]::WriteAllText($cookieFile, 'NETLORE_IMPORT_COOKIE=netlore.session_token=' + (Read-Host -MaskInput 'Paste the cookie value') + [Environment]::NewLine)
```

Keep the session active for the import. Remove the temporary credential file after the import finishes. Use the masked environment prompt above when you run the importer from your own terminal.

After a source check, review the specific claim before publishing. Three candidates remain unverified and are skipped. They are the Anime News Network Encyclopedia, Jisho, and the Qidian listing for Renegade Immortal. MyAnimeList's developer listing verified the canonical website and the anime and manga tracking description on December 12, 2026. The site homepage was inaccessible to the source checker. [Official MyAnimeList listing](https://play.google.com/store/apps/details?id=net.myanimelist.app)

## Editorial order

1. Review evidence and reuse existing published identities. Match directory and fandom categories, then register the intended tags through existing taxonomy controls. Resource draft tags in this bundle guide editorial organization. The directory proposal schema currently stores categories, claims and alternatives.
2. Open **Admin → Content Studio → Review** and choose **Foundation content**. Check the active policy and inspect the sources. Select up to 25 eligible drafts across pages, then choose **Publish selected**, validate the selection, and confirm. Add a review reason if the selection includes a Resource revision. Review the server results before processing unlocked drafts under **Dependencies**. In Trusted publishing, Owners and Admins can publish their own eligible routine drafts. Protected Resource proposals use individual review.
3. Expand **Content Studio** in the staff navigation or use its module cards to open **Creators**. Use matching published fandom, resource and Archive slugs for editorial links. Preserve existing drafts. Treat an organization’s public website and a franchise’s publisher listing as website references.
4. Return to fandom resource associations and directory alternatives after the referenced targets publish. Use the existing association and revision review queues.
5. Create the ordered **Starter Packs** after their dependencies publish. Use the supported local banner presets and confirm publication when ready. Continue in small batches, leaving unverified resources and Archive leads outside the publication queue.

### Complete the current local intake

The December 13 working database has MyAnimeList published and a draft for **MDN Web Docs** in the Creator module. Its staff import records show a foundation run for the current manifest and a dependency run for the older manifest. The saved plan predates the current catalog.

1. Open `/admin/content?view=dependencies` as Owner or Admin. Choose **Process all eligible dependencies → Confirm draft import**. Use the live preview for the exact selection. The working catalog has public endpoints for 49 missing Creators, 12 Starter Packs, 20 Fandom links and 10 Resource-alternative revisions suitable for the automated base check. The importer applies its normal taxonomy, duplicate and review-history checks.
2. Choose **Review imported drafts**. Review and publish the eligible Creators and Starter Packs, including the existing MDN Creator draft, in selections of up to 25. Select **Resource alternatives** to review revisions. Enter a reason if any selected revision requires one. Open **Review queue → Pending Fandom associations → Review imported links in bulk**, inspect the links, choose **Select eligible on this page → Approve selected**, validate and confirm. Open a fandom from the pending list for individual Resource and Archive decisions. Trusted publishing keeps the normal confirmation and audit rules.
3. Rerun the dependency action after publishing the corresponding Creators. **Gintama guide**, **One Piece guide** and **Open-source start** need `franchise-gintama`, `franchise-one-piece` and `project-debian`, respectively.
4. Open `/discover/submit?resource=mdn-web-docs`. Keep `web-dev` and add `devdocs` with the reason “Consult a consolidated browser and developer reference.” Submit the revision for review. Leave the Renegade Immortal association and Jisho → Wiktionary blocked until their source records are eligible and published.
