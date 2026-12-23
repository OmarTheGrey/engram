---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV51.md
  - packages/core/src/plane/text-index.ts
  - packages/core/src/items.ts
supersedes: none
---

**What.** The round's points this card leaves, each with its card (GV51.md, rows marked L). Three need a migration: a generation in `reach_epoch` (GV4, points 1 and 6, and its rebuild limit), the tokeniser's final sigma (GV5, point 6; existing postings would change) and a projection rebuilt in place, all for GV19. Two change the guard path's plans: the withholds and the withheld count read whole (GV40 point 2, GV49), for GV8; `valid_from` compared as text in the fetch's ORDER BY on both backends (GV5, point 3), for GV7 with the fetch's ttl, validity and `complete`. Live or networked: pins, listings, the template check and interim copies, for PC19. Multi-hour: perf-budget MEASURE, the mutation audit. Surfaces: the snapshot's hit rate and the guard form's counts, for GV24. GV18's points (2) and (6) stay in its own pool.

**Why.** Each breaks the card's limits.

**Result.** Recorded.

**Consequence.** Those cards inherit them.
