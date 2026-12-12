# 0010 Creator Directory publication and identity

Administrative session requirements in this record are superseded by [ADR 0012](0012-staff-session-rbac.md).
Creator publication follows [ADR 0014](0014-trusted-editorial-publishing.md).

Creators are editorial records with permanent IDs and slugs. Revisions contain public account references, citations, classifications and tags. Each published revision requires an independent owner or admin with fresh TOTP. Draft preview and listing use the same staff role and authenticator boundary as the rest of the staff console. Normalized account URLs are reserved to a creator when first used, including when a later revision removes them. Sharing an alias or a fandom never establishes a relationship between creators.

Typed associations reference existing fandom, resource, and Archive IDs through foreign keys. The public view only projects published creators and currently visible targets. Withdrawing either side hides its relationship while keeping the other record intact. Private Mutuals may later reference the stable creator ID. Any such reference must stay owner-scoped and outside these projections. Creator withdrawal does not imply deleting personal records.

5B.1 keeps the existing independent review in development. Use a separate local account promoted by the owner through the staff role workflow, then verify its authenticator before reviewing the draft.
