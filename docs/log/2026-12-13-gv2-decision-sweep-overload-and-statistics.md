---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/perf-budget.json
  - research/scripts/perf_budget.py
  - packages/core/bench/guard.ts
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** "At least 10,000 samples over five runs" is read as pooled: five runs of 2,000 guards, the p99 over all 10,000, its interval a seeded hierarchical bootstrap (runs, then guards within each). The sweep starts at 20 guards a second, doubles while p99 holds (to 160), halves while not (to 5), skipping a rate above the probe's capacity. A run stops as overloaded at a request waiting 2 seconds or 256 unanswered; its cell gives no percentile. Stage shares come from a probe of guards one at a time, medians only.

**Why.** Run-to-run variation is what a quiet machine leaves. Starting at the judged rate bounds the time. The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** In the config, tested by `test_perf_budget.py` and `guard-harness.test.ts`.

**Consequence.** Card GV22 reuses the generator and the overload rule.
