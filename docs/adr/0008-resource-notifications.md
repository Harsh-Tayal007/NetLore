# 0008 Resource watches and availability notifications

Keep watches and notifications in owner-scoped tables with forced row-level security. Watches reference published resource IDs. They give the monitoring worker no access to private bookmarks and do not create fetch jobs.

A database trigger delivers alerts only when an observed availability transition commits. Use the observation ID and recipient as the deduplication key. Store the resource revision and state, then resolve titles and links through the current public directory projection.

The account archive includes the owner's watch and notification history. Account deletion cascades to both tables. Notification retention awaits the existing owner review.
