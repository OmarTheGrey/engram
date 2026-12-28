---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV67
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0072-govern-the-real-time-memory-guardrail.md
  - docs/tasks/GV67.md
supersedes: none
---

**What.** The index is the default of the shared opener, not of the plane; `Plane.read` keeps its match.

**Why.** The runner, the benchmarks and every registered config build their own planes, so a default in the opener cannot reach them. `Plane.read` and `POST /read` are what conditions C5 and C7, MERIT and tau2 call, so a read by the index needs an option of its own, a stated cut and a filtered count.

**Result.** Condition C7's tools name the store. An empty read of several words says that a store wants every word, judged from the query alone, so it tells an outsider nothing. ADR 0072 is amended.

**Consequence.** The card lists every builder and what it is given, and what remains: a read by the index, and `engram twin ask`.
