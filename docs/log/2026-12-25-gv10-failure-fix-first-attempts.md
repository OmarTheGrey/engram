---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/count.test.ts
  - packages/core/test/unit/plane/withhold-side-doors.test.ts
  - packages/core/test/unit/plane/consent-review.test.ts
supersedes: none
---

**What.** Three first attempts of the fix pass failed. A second counts table (`item_partition_counts`) added one statement to every first write, which card X15's exact counts and card TW40's consent counts refused. Refusing a write under a held id with the opaque "held by an item you cannot access" broke card TW11's F3 test, which holds such a write equal to an outsider's. Rebuilding `item_counts` through a table of another name made a CREATE TABLE the side-table register does not know.

**Why.** Each changed something another card had pinned.

**Result.** `item_counts` itself is rekeyed by label, dropped and made again in migration 21; the write keeps F3's wording and the declared list names its clause. The tests pass.

**Consequence.** Recorded so a later card does not try the same paths.
