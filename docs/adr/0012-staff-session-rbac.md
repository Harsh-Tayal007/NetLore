# 0012 Staff authorization uses the live application session

Migration 031 replaces the administrative authenticator gates with checks against current roles and scoped assignments. The staff layout resolves the authenticated Better Auth session, and protected PostgreSQL entry points independently resolve the session and current authorization. Role changes take effect on subsequent requests. Same-origin mutation checks, audit writes, revision fencing, independent review, and final-owner protection apply.

The newer policy supersedes administrative MFA requirements in ADRs 0004, 0005, 0009, and 0010. [ADR 0014](0014-trusted-editorial-publishing.md) governs routine review. Optional account MFA still applies at sign-in when enabled. Authenticator replacement and removal, personal account export and deletion, and recovery retain their existing account-security checks.
