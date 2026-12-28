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
  - docs/speed.md
supersedes: none
---

**What.** The reduced baseline times every Govern entry at the middle size, SQLite with a file in the store for each of its 10,000 items, and Postgres with no store. Tools and calls that ask a route already timed with the files, the terminal's keys, the console's controls and the frozen products are timed with no store.

**Why.** Reading the store's files is part of every read and takes seconds at this size. In every row it would hide what is the row's own and take hours.

**Result.** A sample over five seconds is taken three times. A class with a limit stops at five samples once their median is one and a half times past it, except eight entries waited on most. A percentile its samples cannot support is withheld, and its row is undecided, never within.

**Consequence.** docs/speed.md says what is left out. The full baseline is a command the lead decides on.
