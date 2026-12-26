---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/runner/test/b3.test.ts
supersedes: none
---

**What.** The fix pass's whole runs of core and of the runner failed on time limits: two tests of `guard-harness.test.ts` (300 seconds), one of `receipt.test.ts` and one of `secrets.test.ts` (30 each), and one of `b3.test.ts` (300). Every other test of both passed.

**Why.** Up to four whole suites ran on this machine at once. No assertion failed first; `b3.test.ts`'s second message, a leftover folder, follows the timed-out test, whose session was still running.

**Result.** At unchanged limits each file passes alone: `guard-harness.test.ts` 33 tests in 215 seconds, `receipt.test.ts` 114, `secrets.test.ts` 254, and `b3.test.ts` 13 in 347 seconds, after two runs alone on the loaded machine had timed out again. The configuration that test replays also ran as its own gate and exited 0.

**Consequence.** No limit was changed.
