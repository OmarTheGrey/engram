---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/timeline-tables.test.ts
supersedes: none
---

**What.** Six faults planted in the timeline's tables, the one that slipped past the review among them.

**Why.** The review left one fault uncaught and two about rollups not run.

**Result.** An event whose body says another scope, maker, operation or decision than its row now has a case of its own, which fails without the comparison. A rollup that tells the totals nothing, and one they do not follow, were caught already. A rollup that marks itself followed though the one before it was not counted passed every test: it has a case now. Totals of nothing that stay were caught.

**Consequence.** Each rule of the tables has a test that fails without it.
