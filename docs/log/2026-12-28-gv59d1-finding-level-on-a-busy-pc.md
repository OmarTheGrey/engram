---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - docs/decisions/0076-a-guard-asks-its-reach-about-its-hits.md
supersedes: none
---

**What.** The guard's service level at 100,000 items is within reach on SQLite and still missed on Postgres.

**Why.** The judged cell was run on the change and on its base in turn, on a PC where other work used 8 to 13 cores, so this is not a result.

**Result.** The base overloaded in each of its three runs. The change overloaded in none. On SQLite its four runs gave medians of 12 to 14 ms and 99th percentiles of 80, 50, 54 and 50. On Postgres one run gave 23 and 83; in the other a commit stalled for 1.25 s.

**Consequence.** SQLite needs a quiet run to be judged. On Postgres a match costs about 16 microseconds: two visits to its row and a JSON parse for its confidence. A confidence column and an index for liveness should cut that, by a migration.
