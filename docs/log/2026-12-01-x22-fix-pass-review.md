---
date: 2026-12-01
author: claude-agent
type: change
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
  - packages/runner/test/spend-cap.test.ts
  - research/configs/spend-ratios.json
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** The fix pass of X22's review (two blockers, five should-fix): spend is recorded in billed dollars into a shared spend root and summed from there; ratios are per model and endpoint, with cache reads apart; a live lint run is refused under a cap; the spawned tests use temporary roots and no provider key.

**Why.** The review found the cap about 10.7 times over for M1's uncached traffic at wafer/us and under for cache-heavy traffic, and blind to live runs in other worktrees.

**Result.** spend-cap.test.ts: 22 pass; test_run_limits.py: 48 pass. Each fix has a test that fails without it: eight mutations of the runner, one of the ratio data, each caught.

**Consequence.** The operator creates one spend root and sets `ENGRAM_SPEND_ROOT` and `ENGRAM_SPEND_CAP_USD` in every shell that runs a live model.
