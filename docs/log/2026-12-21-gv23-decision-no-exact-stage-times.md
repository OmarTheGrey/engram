---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV23
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/guard-stats.ts
  - packages/server/src/contract.ts
  - packages/server/test/guard-stats.test.ts
supersedes: none
---

**What.** Served guard statistics carry no exact per-guard value: `sum_ms` and `max_ms` are gone, the first guard after start is bucketed like the rest, and the collector keeps counts per bucket only (the terminal interface needs nothing exact, so nothing exact is kept). Made by the orchestrating session under the lead's delegation of 2026-12-03, closing review finding 2.

**Why.** Exact sums and maxima polled between guards gave each guard's exact stage times and roughly when it ran.

**Result.** What a reader can still infer is stated in `STATS_NOTES`, the `--stats-reader` help and the card: by polling, each guard's bucket per stage and rough time; every asker's guard counts and surfaces; how much an asker's question matched, since fetch and filter grow with it. Trust a stats reader as you would a reader of the export.

**Consequence.** GV31's entry reflects it (PR.md, "For GV31").
