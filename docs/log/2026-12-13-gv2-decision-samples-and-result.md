---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/perf_budget.py
  - research/configs/perf-budget.json
  - packages/core/bench/guard.ts
  - research/results/h2-perf-budget.json
supersedes: none
---

**What.** The guard's samples are a file of their own (`research/results/h2-perf-budget-guard-samples.jsonl`, the config's `guard.samples`), and `perf_budget.py` adds the table to `h2-perf-budget.json` as its `guard` block only once that file exists. Until then the result, its MANIFEST row and card X15's committed samples are byte for byte today's. `MEASURE=guard` runs the harness alone; `--append` lets the table be taken in parts. The harness reaches the server package by relative path, as `packages/core/test/property/delegation.test.ts` does, so no dependency is added. A smoke run goes to `research/smoke/`, never to the results.

**Why.** No quiet machine was had while the card was built, so no committed result could move honestly.

**Result.** `make perf-budget` reproduces the committed result's sha256 (0ebdd59c...).

**Consequence.** The measured run moves the row, with a `measurement` entry.
