---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/count.test.ts
  - packages/perf/test/inventory.test.ts
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** The whole suites failed on two faults of this card that its own chosen tests had passed: 2 tests of the query counts and 31 of the performance inventory.

**Why.** The explanation rows, sent many to a statement on Postgres, were prepared one by one on SQLite: a read of ten items prepared 24 statements where it had 15. And the log's inspection had an inner function named `open`, which the inventory reads as the steps of opening a workspace.

**Result.** The insert is prepared once on SQLite, and the function has another name. No expected count and no inventory entry was changed. Both files pass.

**Consequence.** A change made for one database is counted on both before it is called done, and a card runs the query counts with its own tests.
