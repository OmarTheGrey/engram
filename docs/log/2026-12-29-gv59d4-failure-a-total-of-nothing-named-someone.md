---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/timeline-tables.test.ts
  - packages/core/src/plane/timeline-table.ts
supersedes: none
---

**What.** After a rollup and an offboarding the timeline's totals kept rows of zero, each naming the person and a purpose the rolled log no longer tells.

**Why.** A rollup takes a guard's count away and left the row it came from. The tests looked past rows of zero.

**Result.** Found by the review. A total that comes to nothing is deleted with the rollup, and no test looks past one.

**Consequence.** Erased means erased, in a derived table too.
