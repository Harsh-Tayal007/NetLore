# Unlisted bookmark sharing

Open **Share** in a bookmark or collection menu or use **Share selected** in the Library. Choose up to 30 bookmarks and review the public preview. After confirming it, copy the link or share it using the device where supported.

The initial selection includes only explicitly selected URLs. Bookmark titles, collection names, notes, tags and bookmarks from direct subcollections need separate opt-ins. The server checks that the confirmed snapshot still matches the preview. New items do not enter an existing snapshot. The separate curated-sharing option still resolves NetLore records against current publication state.

Suspected authentication URLs and local or private destinations are rejected. NetLore does not fetch URL previews. Review chosen URLs and text for sensitive information before sharing. Accepted URLs are stored exactly as saved.

**Library → Shared links** shows type, dates and status. Active links can be copied, previewed or revoked. Bookmark snapshots can be regenerated at the same URL after another preview and confirmation. Revocation, expiration and account deletion stop hosted access. Copies already made by recipients can persist.

The public route reads an allowlisted snapshot by exact bearer token, uses no-referrer and no-store and stays outside search, sitemap, recommendations and graph. A reference to an unpublished NetLore record disappears from the snapshot.

Apply migration `046_bookmark_share_snapshots.sql` with `npm run db:migrate` or Windows `npm run dev:local:migrate`. Existing curated links are preserved.
