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
  - make test-one T=packages/runner/test/spend-cap.test.ts
supersedes: none
---

**What.** Card X22: before each session of a live run the runner sums every run's paid calls under `.engram/runs`, converts each to billed dollars by its model's list-to-catalogue ratio, input and output apart, and pauses (exit 4, `Stopped.reason` "spend cap", sessions kept) when the next session could cross the cap; the ratios are typed once in `research/configs/spend-ratios.json`.

**Why.** ADR 0054 decision 6: the proof-of-concept programme's 250 billed dollars, judges included, enforced before card PC5; pre-tag condition 7, the runner's half.

**Result.** spend-cap.test.ts: 18 tests pass; test_run_limits.py: 39 pass. Mutations caught: one ratio for input and output (2 tests fail), no estimate (2 fail), no other ledgers (1 fail), a wrong GLM ratio in the data (2 pytest fail). Seven reachable MANIFEST rows rerun alone, sha256 unchanged.

**Consequence.** With `ENGRAM_SPEND_CAP_USD=250` set, a pilot pauses at the cap; unset, every run is as it was.
