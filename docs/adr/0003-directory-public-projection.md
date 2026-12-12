# 0003 Directory public projection

The public directory uses PostgreSQL views with security barriers. The runtime role has read access to those views. Editorial tables and revision snapshots are restricted to the migration role in checkpoint 2A.

Views expose published resources with a current, unredacted revision. Claims and alternatives follow that revision, alternative targets must also be visible, and category paths follow published membership. Page reads share a database snapshot. Search and the sitemap use the same views.

Initial local publication requires an explicit seed command and an existing owner. Projection, revision, evidence, relations, and audit events commit together. Keep the public view boundary when adding editorial workflows.
