# Production security review

| Boundary | Implementation and release evidence |
| --- | --- |
| Public directory, Archive, Fandoms, Creators, Starter Packs, Lost & Found | Public pages, metadata, search, recommendations, graph, share images, and sitemap read published projections. A withdrawn record disappears from live queries. Editorial decisions recheck the current revision, live role and Owner-managed publishing policy. High-risk and separately protected decisions keep their independent-review rules. |
| Account, Library, Mutuals, My Orbit, private search and exports | Live cookie-backed authentication. Owner-scoped Kysely transactions and PostgreSQL row policies. Composite relationships constrain owner and child rows. Session cookies are HttpOnly and Secure on HTTPS. Account export and deletion keep their separate recent-verification requirements. |
| Staff, scoped moderators, and contributor writes | Live session and database role or assigned scope. Staff route checks and database-side permission checks both apply. Staff MFA is the ordinary optional sign-in policy. Server actions use request origins and validated, bounded types. |
| Authentication, extension, and sharing routes | Auth POST allowlist and same-origin JSON. Durable auth budgets hash subjects and ignore forwarded identity claims. The extension checks one configured origin, exchanges verifiers, and uses narrowly scoped, expiring/revocable credentials. Snapshot links are unlisted and revocable. Previously downloaded copies remain with recipients. |
| Imports and locally processed input | Bounded JSON, bookmark HTML and other formats are parsed as data. Import previews are owner scoped. The Gintama importer is an operator CLI, separate from web requests. Ordinary links use explicit scheme validation. Text and search snippets render as text. Share-card text is escaped before local SVG rasterization. |
| Queue and outbound traffic | Dedicated worker role, transaction-safe leases, and audited manual retry. Public monitoring fetches require a separately verified Linux namespace and database approval. Existing DNS pinning, budgets, redirect validation, and local IPC are covered by fixture tests. [Fetch isolation gate](fetch-isolation.md) |
| Service worker and shared caches | Only immutable Next assets and known public offline files enter the app cache. Navigations bypass the HTTP cache and fall back to a generic offline page. Private data and API responses are excluded. Cached card bytes are bounded and still require a fresh published record lookup. |

## Confirmed changes

- **Medium · response coverage.** Global frame protection, MIME sniffing defense, referrer policy, permissions policy and production HSTS. The enforced CSP constrains document base, forms, framing and plugins. A restrictive script or style policy still needs a staged browser review against hydration and the existing animation system.
- **Medium · share-card resource limits.** The public render route bounds simultaneous work and sends a short retry hint when full. The process-local cache holds at most 32 PNGs and 4 MiB, keyed by public card fields. No shared cache service is required.
- **Low · configuration.** Reject obvious production secret placeholders and PostgreSQL URL parameters that could override role or connection identity. Hostname, proxy headers and real credentials still require rehearsal.
- **Low · offline and indexing.** Fetch offline assets without credentials, bump the static cache version, bypass browser HTTP caching for navigations, and send noindex on private and unlisted routes. Resource details remain indexable.

## Release checks

Run the package advisory audit on the locked tree and separately patch the Node runtime. Keep ingress as the only external entry point. Shared authentication budgets can create contention at higher traffic and must be tested with the chosen ingress, rather than keyed to client-supplied forwarding headers. Enable outbound fetch only after the Linux isolation attestations. Independently check login, revocation, role change, a forged or foreign record reference, and withdrawal on the deployed configuration. [Production gates](release-gate.md)
