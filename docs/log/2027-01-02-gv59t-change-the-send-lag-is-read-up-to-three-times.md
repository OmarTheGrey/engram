---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/bench/open-loop.ts
supersedes: none
---

**What.** The test that the load generator sends on time while its server stalls reads the times up to three times, against the same bounds.

**Why.** It failed in whole runs of cards GV4, GV19 and this one, by a lag just over 25 milliseconds in one case, and passed alone. A busy machine only ever makes the client later.

**Result.** Each reading is held to every bound, and what is no time (80 answers, all complete, no overload) fails at once. With the client made to wait for each answer, the fault the test is for, every reading fails: 191 milliseconds late against 25.

**Consequence.** No bound moved. A test of time under load says which way load can move it, and repeats only that.
