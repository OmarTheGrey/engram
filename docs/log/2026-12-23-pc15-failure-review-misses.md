---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/tests/test_guard_baselines.py
  - packages/runner/test/guard-models.test.ts
supersedes: none
---

**What.** The build missed the review's four blocking defects of 2026-12-23. Each new test failed on the built code first: the table on baselines wider than the guards (3 table tests); the guard's input without the scope (4 runner tests, Llama Guard's system turn among them); the output filter replaying a refused write (the planted `c2Reads` test crashed on a write with no content, and both `replies` tests found no rebuild check); the live Llama Guard run with no template check, and the repeated request's cost (2 tests).

**Why.** The build's tests held what the code did on the fixture, whose C2 sessions write nothing and whose baselines cover the guards' checkpoints exactly; nothing planted the cases a live run meets.

**Result.** All 9 runner and 3 table cases pass after the fix.

**Consequence.** Planted rows beside the fixture for every path a live run takes.
