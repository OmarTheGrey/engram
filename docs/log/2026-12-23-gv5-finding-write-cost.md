---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/count.test.ts
  - packages/core/test/bench/consent-counts.test.ts
  - research/results/h2-perf-budget-samples.jsonl
supersedes: none
---

**What.** The index is kept on every append, with or without the option, since a plane built with it may open any log. A new item's write now runs 19 statements where it ran 17 (its row, returning its number, and its words); a changed item's three; an erased item's two, and an offboarding merges the segments once. The first version read the row before writing it, three and four statements; the projection's own `before` says whether a row exists and holds words, so that read was dropped.

**Why.** Recorded so the query counts in card X15's committed samples are read right: `make perf-budget CHECK=1` compares a fresh run's query counts with them and will now differ on writes.

**Result.** Counts restated in the two count tests. The perf-budget samples are not rerun (no multi-hour runs this round).

**Consequence.** Backlog: `make perf-budget MEASURE=1`, then the row's measurement entry.
