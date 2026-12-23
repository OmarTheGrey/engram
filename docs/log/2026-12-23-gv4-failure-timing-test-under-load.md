---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the first full run of the core project on SQLite, `guard-harness.test.ts`'s client test ("a 200 ms stall is charged to the requests that waited, and the client's send lag stays bounded") failed. Run alone it passed, and it passed again in the later full run of the core project on both backends (223 files, 6,056 tests, exit 0).

**Why.** Load: four other agents were running suites on the machine, and the test bounds a client's send lag in wall time against a stub server. The card changes nothing it runs.

**Result.** Both runs reported here; no change made.

**Consequence.** None.
