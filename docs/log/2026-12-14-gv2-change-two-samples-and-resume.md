---
date: 2026-12-14
author: claude-orchestrator
type: change
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - packages/core/bench/workload.ts
  - research/scripts/perf_budget.py
  - packages/core/test/bench/guard-harness.test.ts
  - research/tests/test_perf_budget.py
supersedes: none
---

**What.** The judged sample at 20 guards a second only, the sweep sample elsewhere (`runShape`), each run recording its role; each cell's runs written together when it ends; `--append` resumes a table, skipping the cells, probes, seeds and skips a file holds and refusing a file measured under another workload or code hash (`codeHash`: core, server, adapters and the bench); the plan of cells and its estimate (`estimate`) printed first; the capacity row saying how it was found and from how many guards.

**Why.** The coordinator's decision of 2026-12-14.

**Result.** Pilot-run code edited: none. Registered bytes: `make perf-budget` reproduces the committed result. Tests: the harness's 23 and the script's 37 pass; the new ones were committed failing first.

**Consequence.** No measured table yet.
