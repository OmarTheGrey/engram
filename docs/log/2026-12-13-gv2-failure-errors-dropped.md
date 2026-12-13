---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/perf_budget.py
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** Failed requests were dropped from the percentiles and from the sweep's decision, so a cell whose writes all failed, and so added no write load, could be met.

**Why.** The samples kept only status 200 for the latency arrays and nothing looked at the rest.

**Result.** Finding 4; every request carries its outcome and any error makes the cell errored and missed.

**Consequence.** Closed in the fix pass; no measured table was taken before it.
