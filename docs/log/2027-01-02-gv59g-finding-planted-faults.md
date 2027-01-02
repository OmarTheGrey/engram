---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/log/cut-work.test.ts
  - packages/core/test/bench/guard-round-trips.test.ts
  - packages/core/test/db/kept-plans.test.ts
  - packages/core/test/unit/plane/policy-history-work.test.ts
  - packages/cli/test/doctor-work.test.ts
supersedes: none
---

**What.** Fifteen faults were planted, one at a time, in what card GV59g changed: work done twice again, a limit taken away, a name not undone, rows believed that are old, an unknown migration let through.

**Why.** A budget that no regression fails is no budget.

**Result.** Thirteen failed their test at once. Two did not. A page of reads that no longer ended before a very wide one cost memory, and nothing counted it: a rollup's pages over two such reads now are. An explanation row that named its grants twice, once with an escaped letter, was in no fixture: it is in the log whose files are held to the code before.

**Consequence.** Counts of statements and rows say nothing of what one process does to another. The fault the review found was of that kind (docs/log/2027-01-02-gv59g-failure-a-mapped-file-kept-a-deleted-word.md).
