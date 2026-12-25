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

**What.** Smoke soaks on a loaded machine (1,000 items, 1,000 reads; other processes at about ten cores). At 40 guards a second for 5 s: 180 guards, all decided, p50 5.7 ms, p99 33 ms, about 4,300 bytes and 1.1 events a guard. At 600 a second for 4 s, after the queue's fix: 2,160 guards all answered, 204 decided, 1,956 refused as an overload (101 for their wait), a peak of 64 held, the decided ones at a median of 764 ms. No admission violation in either; every event that moved the reach epoch was an allowed write of a new item.

**Why.** To see the harness, the script and both refusal paths work end to end. Smoke figures, not a result.

**Result.** Both tables are marked not a result; research/results is unchanged.

**Consequence.** A queue of 64 holds a guard for most of a second under overload; the full run (Backlog) says whether it should be shorter.
