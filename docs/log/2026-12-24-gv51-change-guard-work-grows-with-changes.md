---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/principal.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/src/events.ts
  - packages/core/test/unit/plane/guard-work.test.ts
  - packages/core/test/unit/plane/index-rank.test.ts
supersedes: none
---

**What.** Card GV51, expanded from its stub and built. Under the lock the reach is asked by id (binary search, changes laid over) and its list built only when a read needs it; `indexCandidates` takes a membership test and the granted or sealed subset; the ranking adds the fetch's hit counts (`totalFromHits`) and builds components for the shown items only. At resolve, with the per-handle carry on (off by default), a moved epoch makes snapshots shells, carried forward from the events since. Scope slices are shared between askers.

**Why.** GV50's items 6 and 7 and proposals 2 and 3.

**Result.** Counted work in `guard-work.test.ts`; ranking bit for bit in `index-rank.test.ts`. Pilot-run code edited: items.ts, plane/read.ts, plane/principal.ts, events.ts. Registered bytes: see the registered-bytes finding.

**Consequence.** `make perf-budget CHECK` and a wall-clock run, backlogged, would show the value.
