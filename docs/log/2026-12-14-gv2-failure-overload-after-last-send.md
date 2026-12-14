---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/open-loop.ts
  - research/scripts/perf_budget.py
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** Once the last request was sent the client stopped checking for overload, so requests still queued at the server waited 3.8 to 4.7 seconds against the 2-second rule and the runs were recorded complete; and a guard that timed out was recorded abandoned and silently left out of the percentiles of a run not marked overloaded, the slowest latency of all dropped from the p99.

**Why.** The check returned once nothing more was to be sent, and the script counted only completed guards.

**Result.** The check runs until nothing is in flight; a request abandoned in a run not overloaded makes the cell missed, its count printed. A stub server that answers the last requests late, and one that never answers one, test both.

**Consequence.** Closed in the third fix pass.
