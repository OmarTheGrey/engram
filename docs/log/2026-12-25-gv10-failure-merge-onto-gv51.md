---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/items.ts
  - packages/core/test/property/timing-parity.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** Two first merge attempts onto card GV51 failed. The partition check judged each partition with a reader and an owner both empty, so every partition counted as the reader's own and none was uncleared. Then the partitions were read from `item_counts` whole and filtered in memory, and the owner seek ran only when an uncleared partition existed: the timing-parity property found a guard doing one more statement and three more rows when the log held an item above its asker's clearance.

**Why.** An empty id matched an empty owner; and work decided by hidden rows is the channel the property forbids.

**Result.** The check judges as another's reader (an id no owner holds); the partitions statement carries the clearance and the owner seek always runs under clearance with its condition in the statement. Both pass on both backends.

**Consequence.** Work is decided by the statement, not hidden rows.
