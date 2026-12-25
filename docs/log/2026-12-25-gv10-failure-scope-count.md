---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** Under clearance, `reachableCount` replaced the sum of `item_counts` with `count(*)` over the items of the reader's readable scopes, so every read by id and every guard over candidates visited every item of those scopes. read.ts still said "never a scan"; guard-plans called the statement a seek and the parity arm counted rows returned only, so neither saw it.

**Why.** `item_counts` had no label columns, and the plan check tells a seek from a scan, not a seek that visits a whole scope.

**Result.** A counted-work test (the items table reached by key or owner index only, statements and rows equal for 3 and 120 hidden items) failed on the old count and passes on the new one, which sums `item_counts` keyed by label and seeks the reader's own items by owner.

**Consequence.** A plan's index name is now part of the counted measure.
