---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - packages/core/bench/guard.ts
  - packages/core/bench/open-loop.ts
  - packages/core/bench/seed-loader.ts
  - packages/core/test/bench/seed-loader.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - research/scripts/perf_budget.py
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** The guard's latency harness: the workload file; the bulk loader (100,000 items seeded in minutes instead of hours, its log equal to Plane.write's byte for byte); the open-loop generator on its own thread; the harness serving `engram serve`'s app on loopback, stage times from the export's spans, counts from a counting handle, the quiet check, garbage-collection pauses; the table in `perf_budget.py`; `make perf-budget MEASURE=guard`, `SMOKE=1` and `CHECK=guard`.

**Why.** ADR 0073, decision 14.

**Result.** Pilot-run code edited: none (`packages/core/src` and `packages/server` untouched). Registered bytes: `make perf-budget` reproduces `h2-perf-budget.json` byte for byte; no preset decision changes, since nothing under `src` moved. Tests: the loader's 8, the harness's 13, the script's 30, all passing.

**Consequence.** The measured table is the orchestrating session's step.
