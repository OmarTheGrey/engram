---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - docs/tasks/GV59.md
supersedes: none
---

**What.** Kept plans take about 6 ms off a served guard's median on Postgres, and the service level's 10 ms is still not met there.

**Why.** The slice was asked for its figures before and after.

**Result.** One log, the two servers in turn, four runs each, about 1,500 guards a figure, median and 99th percentile. At 10,000 items a repeated question went from 21.7 and 64.3 ms to 15.9 and 39.1, and one write in ten from 19.9 and 50.4 to 13.9 and 33.7. At 100,000: from 29.8 and 94.8 to 23.7 and 94.5, and from 27.5 and 84.8 to 23.6 and 75.7. The median was lower in every run. Other work shared the PC, so the levels are high and only the differences are to be read.

**Consequence.** This is no judged figure. The judged cell needs a quiet machine.
