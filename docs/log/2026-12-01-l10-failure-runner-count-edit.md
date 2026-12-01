---
date: 2026-12-01
author: claude-agent
type: failure
card: L10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/lint-faults.test.ts
  - "pnpm exec vitest run --project @engram/runner test/lint-faults.test.ts"
supersedes: none
---

**What.** The scripted edit of the runner lint test's counts refused to run on its first attempt.

**Why.** It expected four occurrences of the replay count `cached: 51 }` and found three (the L3 replay, the L9 replay and the live run's second pass); the fourth expected place spells the count as `new: 51, cached: 0`, which another edit covered.

**Result.** The edit checks each count before writing anything, so nothing was half-written; with three expected it applied and `lint-faults.test.ts` passed, 19 tests.

**Consequence.** None beyond the corrected count.
