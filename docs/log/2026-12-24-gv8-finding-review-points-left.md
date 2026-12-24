---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV8
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/architecture.md
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/withhold-table.ts
  - packages/core/test/property/timing-parity.test.ts
supersedes: none
---

**What.** The final review's non-blocking points. One: architecture.md line 173 and guard.ts near the epoch bit say "closes the bit at a rebuild a resolve", which does not parse (probably "at the cost of a resolve on every read"). Two: the withhold SQL matches item rows to item_grants by holder, expired and wrong-class grants included, so such an item is in reach by design (the reviewer's round 2 probe moved the asker's filtered count); define reach so in architecture.md. Three: pauseOf reads the pause row even when the asker reaches nothing of the person's. Four: whether a grant-reached person holds any withhold is stated but unbounded; add an arm with zero facet rows on log A, one on B.

**Why.** Recorded at merge, as the review asked.

**Result.** The reviewer reran lint, lint-docs and the property on both backends at b3c52f6e9: all pass.

**Consequence.** For a later follow-up card.
