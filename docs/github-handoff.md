# Private GitHub handoff

1. In GitHub, choose **New repository** under the approved owner or organization. Select **Private** and leave README, license and ignore-file initialization unchecked. Confirm the repository is empty and the intended collaborators have access. [GitHub's import instructions](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
2. From this checkout, verify the branch and connect the private repository using its HTTPS clone URL. Use Git's existing credential manager to authenticate.

   ```powershell
   git status --short --branch
   git log -3 --oneline
   git remote -v
   $origin = Read-Host 'Private GitHub HTTPS clone URL'
   git remote add origin "$origin"
   git remote get-url origin
   ```

   If `origin` already exists, confirm it matches the intended private repository before continuing.

3. After confirming the URL and visibility, push the existing `main` history.

   ```powershell
   git push -u origin main
   ```

4. In **Actions → NetLore checks**, open the run for the pushed commit and check job **verify**. The job installs from the lockfile, runs lint and strict TypeScript, tests, disposable PostgreSQL suites, dependency and module checks, then builds with Webpack. It uses test-only credentials and synthetic build settings. If Actions is disabled, enable it under **Settings → Actions → General**. A green local run leaves hosted verification pending.
5. After the first passing run, open **Settings → Branches**, add a protection rule for `main` where supported, require pull requests and the GitHub Actions **verify** check, and leave force pushes and deletion disabled. Require an approving review only when an independent reviewer is available. On a private plan without protection support, use pull requests and verify the checks before merging. [GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
6. Once deployment is authorized, add only credentials required by the approved deployment workflow under **Settings → Environments → staging** where supported. Keep web auth, database and backup secrets in the corresponding host or provider stores. The existing check workflow needs no deployment secrets. [GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

## Private staging checklist

| Gate | Linux VPS with Compose | Railway alternative |
| --- | --- | --- |
| Services and PostgreSQL | Use a fresh private Compose project with web, one worker, persistent PostgreSQL, and one-shot migrations. Keep the Caddy ingress profile off during internal checks. | Use the Dockerfile's web and operations images as separate services, one worker replica and PostgreSQL with persistent storage on the private network. Use a private one-off operator job. |
| Configuration and schema | Provide protected web, worker and migration environment files. Provision distinct `netlore_runtime`, `netlore_migrator` and `netlore_worker` roles. Apply migrations and refresh worker grants. | Use the same role split and direct database URLs for migrations and the worker. Supply environment variables through the appropriate service. Verify /api/health/ready and the worker heartbeat. |
| Catalog and identity | Provision clean target staff accounts. Validate and dry-run the public catalog transfer, then prepare drafts in bounded batches for review. | Use the same transfer on private staging. |
| HTTPS, mail and monitoring | For authorized ingress, verify DNS, Caddy TLS and canonical origin. Keep registration closed until a transactional email path passes delivery, verification and recovery checks. Set up independent liveness/readiness alerts. | Use the approved HTTPS ingress and canonical origin. Apply the same email and external alert gates. |
| Backup and rollback | Keep encrypted off-host copies and the deletion ledger. Rehearse restore in isolation. Retain the prior image and roll it back only if compatible with the applied schema. Rehearse a verified restore and ledger replay before any database cutover. | Verify volume backups and off-platform dumps. Rehearse restore and pin the previous service image. Apply the same schema compatibility and database cutover checks. |

Keep isolated fetch and network monitoring disabled until the isolation gate is verified. [Production commands and environment](production-deployment.md) · [Railway handoff](staging-options.md#provider-handoff) · [Public catalog transfer](editorial-catalog-transfer.md) · [Backup and recovery](production-operations.md)
