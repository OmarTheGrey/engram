---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the second review's whole run of core's project, the guard harness's tests on embedded Postgres timed out at 300 seconds; 247 of 248 files passed.

**Why.** Machine load: up to seven other agents ran beside it, and the Postgres half of that file is its slowest.

**Result.** The file passed alone (33 tests, 87 seconds).

**Consequence.** None for the card.
