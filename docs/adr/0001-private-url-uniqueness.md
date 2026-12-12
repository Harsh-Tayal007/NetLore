# Private URL uniqueness

The private URL registry accepts URLs up to 4 KiB. A direct B-tree unique index over the full URL can exceed PostgreSQL's index entry limit for long, incompressible values.

Store a generated SHA-256 digest and enforce uniqueness on the owner and digest. Lookups also compare the full normalized URL. If two distinct URLs produce the same digest for one owner, the unique constraint rejects the second insert and the transaction rolls back.

The application takes an owner-scoped transaction lock for save, edit, and delete so duplicate checks and orphan cleanup remain consistent.
