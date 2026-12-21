---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** The first build's reach (`scope IN (...) OR id IN (subquery)`) planned a sequential or full key scan of the items on Postgres and, with statistics, a full index scan on SQLite; its second look (`SELECT DISTINCT item_id FROM events WHERE seq > ?`) read the whole item index of the events under the write lock on every read; the retired lookup's `OR content_digest IS NULL` walked the scope. Its documents said "rows read" where its test counted rows returned.

**Why.** A count of rows returned is blind to what a statement reads.

**Result.** Found by the review (finding 2) by EXPLAIN at 10,000 items. Closed by the reach as a union of seeks, the second look as a range of the events' key, the lookup split over the digest index, and a plan test over every statement of the path.

**Consequence.** Documents say rows returned.
