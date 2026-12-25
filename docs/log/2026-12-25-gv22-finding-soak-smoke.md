---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV22
chapter: implementation
pillar: evaluation
hypothesis: none
evidence:
  - packages/core/bench/guard-load.ts
  - research/scripts/guard_load.py
  - research/configs/guard-load.json
supersedes: none
---

**What.** `make guard-load SMOKE=1 ALLOW_LOADED=1` on this loaded machine (1,000 items, 1,000 reads, 40 guards a second for 5 s, admission at its defaults): 200 arrivals, 180 guards all decided, 20 writes; no guard refused or cut; the admission check replayed 180 answers unloaded with no violation, every epoch move an allowed write of a new item; decided guards p50 12.9 ms and p99 110 ms; about 4,300 bytes and 1.1 events appended a guard, 12.6 ms of main-thread time a guard.

**Why.** The harness and the script work end to end; the figures are a smoke run's, not a result.

**Result.** The table went to `.engram/guard-load/table.json`, marked not a result; research/results is unchanged.

**Consequence.** The full run (Backlog) gives the rates past the level and the capacity model.
