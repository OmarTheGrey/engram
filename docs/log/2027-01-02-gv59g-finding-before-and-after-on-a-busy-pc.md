---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/core/src/log/rollup.ts
  - packages/core/src/db/postgres.ts
supersedes: none
---

**What.** Doctor and a rollup, before and after card GV59g, in turn on copies of the baseline's middle world, and a guard on a Postgres log of its own.

**Why.** Other suites shared the PC, so only differences are to be read.

**Result.** Medians. A rollup of 90,000 reads, five pairs: 59.6 to 52.0 seconds, and 38.1 to 35.5 of processor time. A page cache of 256 MB was faster in three rounds of five and slower in two, so it is not kept. A guard at 10,000 items and 30,000 reads, three pairs of 300: 18.4 to 14.2 ms. Doctor with no store: 9.9 to 6.8 seconds over 11 pairs, level at 6.0 over eight; with 10,000 files, 6.8 to 6.1 over eight.

**Consequence.** Doctor's one second is not shown: a git call took 0.2 to 1.6, and four follow one another. The guard's level needs the quiet run.
