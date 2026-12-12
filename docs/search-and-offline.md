# Search and installed NetLore

Public discovery at `/search` searches Resources, Archive entries, Fandoms, Creators, and Starter Packs. Results rank exact titles and aliases above prefixes, tags, and description matches. Publication time breaks ties where available. Unicode search uses NFC and case-insensitive matching. Use the filters for fandom associations, category, tag, Creator platform, publication date, Archive date precision, and recorded resource availability. Public search shows up to 20 results per page, up to 20 pages.

Published Lost & Found requests appear in public search and have their own type filter. The [Lost & Found workspace](/lost-and-found) also filters by request kind, status, tag, and linked Archive entry. Archive and Graveyard connect to the reviewed requests. Verified members and staff can submit requests and evidence using the existing contribution limits. Owners and admins independently publish requests and review suggestions. A Found decision needs a live published Resource or Archive record, or a reviewed snapshot URL. If the only linked record is withdrawn, the public request shows Unresolved. Recorded monitoring status and documented alternatives remain separate from editorial recovery decisions.

The [Public Knowledge Graph](/graph) uses live published projections. Its edges come from non-spoiler fandom associations, published creator associations, starter pack items and fandoms, and published resource alternatives. Search for a record to focus its cluster. Expand neighbors, filter node types, or switch between radial, grouped, and list views. The overview samples up to four records per type. A focused view shows up to twelve neighbors per cluster, three clusters, and 72 edges. Private workspace records stay outside the graph.

Home shows up to five recommendations. Public suggestions draw from published catalogs. Related discoveries on record pages use explicit relationships and shared taxonomy. Signed-in readers can opt in under **Recommendation preferences**. Personalized suggestions rank links from followed fandoms and published resources matching saved bookmarks, then use shared categories and tags from the 40 most recent bookmarks. Already-saved resources are excluded when personalization is on. Home dismissals and consent are account-scoped and included in the account archive. Use **Use public suggestions** to stop using private signals, or **Restore dismissed suggestions** to clear dismissal history. Up to 50 dismissals are retained.

My workspace searches authenticated Library and Mutuals records with an optional collection or circle. It uses POST and the same owner-scoped queries used by workspace pages. Results include matching bookmark notes and historical identities through links to their records. Refine the query if the first 20 Library or Mutuals matches are insufficient. Combined search labels published and private results separately.

Share published record URLs from their record pages. Open Graph tags use the canonical URL and a landscape PNG. Individual cards and unlisted collection snapshots require a live connection. Collection links resolve only by token, stay out of search, and send no-store and no-referrer headers. Revocation removes access to the live snapshot. Existing copies and social service caches expire independently.

To install, run a production instance on HTTPS or local loopback and use Install NetLore when the browser offers it. Safari on iOS uses Share → Add to Home Screen. The service worker starts only in production. It caches the offline fallback, its branding, and same-origin immutable Next.js scripts, styles and fonts. Navigation always uses the network. If the network is down, the generic fallback appears. Personal records, staff pages, API responses, and authenticated HTML stay out of offline storage. Close existing NetLore windows to let a waiting service worker update activate.

After applying migrations, use the production Webpack configuration for a local installation review.

```powershell
$env:NETLORE_ISOLATED_BUILD = '1'
node .\node_modules\next\dist\bin\next build --webpack
node .\node_modules\next\dist\bin\next start --hostname 127.0.0.1
```
