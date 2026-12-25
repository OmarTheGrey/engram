---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/src/events.ts
  - packages/core/src/items.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** Under clearance, a read by id's and a guard over candidates' reach count is the sum of `item_counts` over the readable scopes' partitions the reader is cleared for, plus a count of its own items in the others by a new owner index. Migration 21 drops `item_counts` and makes it again keyed by scope, class, status, stated level and stated category, rather than adding a second counts table.

**Why.** The review's recommendation, O(partitions). Rekeying keeps every write's statements as they were, so card X15's counts and the committed perf-budget samples' query counts stay true; a second table added one statement per write.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). A counted-work test holds the work equal for 3 and 120 hidden items.

**Consequence.** The out-of-reach count means what it meant.
