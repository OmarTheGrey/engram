---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/principal.ts
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** The text index's partition is scope, class, stated level and stated category; migration 21 refills it. A guard asks only the partitions its cleared reach holds; its own item in a partition it is not cleared for is matched over content. The reach's statements carry the clearance condition (`clearCond`, a residual on the scope and grant seeks), and the principal snapshot's key carries the clearance.

**Why.** A default is per scope level and class, so without the class one partition would mix items cleared and not. Filtering in memory would return rows above clearance, so rows read would move with them; the parity arm failed so before the condition.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). Guard plans seek on both backends.

**Consequence.** Policy-dependent partitions need no rebuild.
