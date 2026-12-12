# 0004 Editorial publication

Administrative session requirements in this record are superseded by [ADR 0012](0012-staff-session-rbac.md).
Routine publication is governed by [ADR 0014](0014-trusted-editorial-publishing.md).

PostgreSQL functions are the runtime entry points for proposals, reviews, reports, and votes. The runtime role receives execute access and reads published views. Private workflow tables use forced RLS and grant no direct runtime access. The functions resolve the live Better Auth session and scope staff access to verified TOTP sessions.

Approval locks the proposal and checks the resource's current revision. The decision, revision, relationships, public projection, and audit events commit together. Changing a published canonical destination or reverting a revision requires two distinct reviewers in addition to the proposer. Reverts publish a new revision and preserve history.

Votes require a verified email. Public readers receive a score and signed-in voters can read their own vote. Private reports are visible to moderators, admins, and owners.
