---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/global-setup.ts
supersedes: none
---

**What.** The tests' Postgres server keeps its default settings.

**Why.** The machine's disk was busy 98 per cent of the time with five suites running, so a server that writes less looked like a gain: no checkpoint within a run, a minimal and compressed write-ahead log, commits still synced.

**Result.** Over five files and 222 tests it wrote 305 MB in 61,800 writes, against 323 MB in 63,589 without. No clear gain, as card GV57 found of `fsync=off`, so it was taken out. What does lower the writes is fewer tables made: a whole core run went from 20.9 to 15.3 GB with schemas kept.

**Consequence.** None.
