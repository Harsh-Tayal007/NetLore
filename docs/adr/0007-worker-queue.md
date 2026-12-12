# 0007 PostgreSQL worker queue

Keep queue tables, recurrence, and process heartbeats in a separate schema. A dedicated login receives only explicit execution grants for the queue operations. The migration and the worker grants can be applied independently.

Use PostgreSQL row locks and unique schedule keys to coalesce missed ticks and prevent duplicate claims. Use a per-attempt lease token to fence stale workers. The checkpoint's recovery sweep and acknowledgement commit in the same transaction. Later job types must make their own durable effects idempotent under retry.

See [worker setup](../background-worker.md).
