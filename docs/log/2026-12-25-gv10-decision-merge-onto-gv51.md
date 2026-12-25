---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/principal.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** Rebased on card GV51 (#368), which reads the reach as two seeks (columnRows, grantedRows) and shares scope slices between askers. The clearance condition is now in both seeks; a slice read under clearance is kept under the scope, the reader and its partitions; a carry keeps only cleared items. A guard on the text index reads the partitions present from `item_counts` (keyed by label), the clearance in the statement, and its asker's own uncleared items by the owner index, never listing the reach.

**Why.** Such a slice holds its reader's own items too. Reading partitions from the pool would list the reach.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). Under clearance GV51's lookup path is not taken.

**Consequence.** Slices are shared across askers only without clearance.
