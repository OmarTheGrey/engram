---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GOVERN-PLAN
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0073-the-govern-plan-revised-after-review.md
  - docs/tasks/GV2.md
  - research/results/h2-perf-budget.json
supersedes: none
---

**What.** The guard's service level is defined and proposed as the thesis's committed target (ADR 0073, decision 14).

**Why.** The feedback asked for under 50 ms; a level with no stated workload or boundary cannot be missed.

**Result.** The 50 ms covers the guard's own added time, from the request arriving at the served route to the response leaving, its record committed, on loopback; not the model, a remote database or speech. Proposed: p99 at most 50 ms and median at most 10 ms with 100,000 items, a cap of 10 results, 20 guards a second with one write in ten, durability stated, on SQLite and the embedded Postgres. Reported with no target: the highest rate holding p99, cold paths, three surfaces, the gateway's added time to first token. Card GV2 measures it open-loop.

**Consequence.** A miss at gate C is explained and carded, never tuned.
