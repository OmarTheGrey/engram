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

**Why.** Other agents' suites shared the PC, so only the differences are to be read.

**Result.** Medians. A rollup of 90,000 reads, six pairs: 55.4 to 44.1 seconds, 39.7 to 34.3 of processor time. A guard at 10,000 items and 30,000 reads, three pairs of 300: 18.4 to 14.2 ms. Doctor with no store: 9.9 to 6.8 seconds over 11 pairs, level at 6.0 over eight; with 10,000 files, 6.8 to 6.1 over eight.

**Consequence.** Doctor's one second is not shown. In a quieter moment the code before took 1.0 to 1.2 with no store. Here one git call took 0.2 to 1.6, and it makes four, one after another. The guard's level needs the quiet run.
