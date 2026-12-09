---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/runner/test/lint-faults.test.ts
  - packages/runner/test/b3.test.ts
supersedes: none
---

**What.** The review's run of the runner, core, twin-agpl and scripts projects timed out in two files, `lint-faults.test.ts` at its 30 s limit and `b3.test.ts` at 300 s.

**Why.** Other builders ran their suites on the same machine at the same time; neither file touches extraction.

**Result.** Both files rerun alone passed, 32 tests. The fix pass ran the same four projects again with no timeout: 7,034 tests passed, 3 skipped (`pnpm exec vitest run`, those four projects).

**Consequence.** None for the code; logged once, as the brief asks.
