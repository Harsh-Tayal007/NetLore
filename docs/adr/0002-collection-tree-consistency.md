# Collection tree consistency

Collections use owner-scoped parent references. A trigger checks each proposed parent against the current ancestor chain and moved subtree, with an eight-level limit.

The trigger writes an owner-specific guard row before validation. Concurrent moves therefore serialize under ordinary isolation. If a move attempts to validate against a stale repeatable-read snapshot, PostgreSQL aborts it. Application library mutations also share an owner-scoped transaction lock to keep bookmark revisions and membership changes consistent.

Deleting a collection requires moving its children first and removes only the collection's membership links.
