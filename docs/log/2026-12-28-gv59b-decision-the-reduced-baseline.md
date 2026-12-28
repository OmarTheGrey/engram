---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/plan.ts
  - packages/perf/src/run/enough.ts
  - docs/speed.md
supersedes: none
---

**What.** The reduced baseline times every Govern entry on SQLite at the middle size, with a file in the store for each of its 10,000 items, and on Postgres with none. What asks a route already timed with the files, keys, controls and the frozen products have no store.

**Why.** Reading the files is part of every read and takes seconds at this size. In every row it would hide the row's own time.

**Result.** Three samples decide a median half as slow again as its limit, one a call ten times past it and over eight seconds. Eleven entries waited on most, and every guard, are given all theirs. A percentile its samples cannot support is withheld: such a row is over or undecided, never within.

**Consequence.** docs/speed.md says what is left out. The full baseline is the lead's to order.
