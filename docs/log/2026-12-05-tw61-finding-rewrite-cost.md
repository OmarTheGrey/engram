---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/bench/workload.ts
supersedes: none
---

**What.** The floor makes a rewrite read its id's history; the plane-overhead suite never rewrites (each timed write takes a new id), so it cannot see the cost.

**Why.** Median of 41 rewrites in process on SQLite of an item with 100 or 1,000 versions (same words / new words), under load: floor off 0.45 / 0.28 ms and 0.17 / 0.18 ms; first pass 0.89 / 1.26 ms and 5.71 / 5.45 ms; after the fix (write and promote rows only, a stop at the first version holding the words, no read when the kind is already the least trusted) 0.50 / 1.34 ms and 1.30 / 6.49 ms.

**Result.** Same words got cheaper; new words still read every version.

**Consequence.** Follow-up: a rewrite cell would move the committed samples, so it is not added; a first-holder side table would make it constant.
