---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - docs/decisions/0076-a-guard-asks-its-reach-about-its-hits.md
supersedes: none
---

**What.** At 100,000 items the guard missed its service level because most guards read their asker's whole reach.

**Why.** The principal snapshot is dropped by any event that can change what anyone reaches, and one call in ten of the registered workload is a write.

**Result.** Counted on that workload, one call at a time on SQLite: 692 of 800 guards missed their snapshot and spent 33 ms resolving; the 108 that hit spent 0.12 ms. In card GV68's samples the thread was busy 61 per cent of the time, and the slowest hundredth waited 512 ms for 52 ms of their own work. Garbage collection was about 14 ms of that, and the commit 3. On a hit the fetch was the largest stage: every match was read whole.

**Consequence.** The reach, then the fetch, were changed. The commit was left alone.
