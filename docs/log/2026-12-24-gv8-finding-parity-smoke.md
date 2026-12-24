---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV8
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - research/scripts/perf_budget.py
supersedes: none
---

**What.** `make perf-budget SMOKE=parity` (SQLite, 1,000 items, 100 and 1,000 hidden, 40 guards a cell, on a loaded machine) ran in 26 seconds: every guard's statements and rows equal at both counts, measured at the route, and the verdict not judged, as a loaded machine's must be.

**Why.** A check that the harness's parity mode and the script's block work end to end, not a measurement.

**Result.** Written to .engram/gv8-smoke, never committed; no figure from it is a result.

**Consequence.** The registered run is MEASURE=parity, backlog.
