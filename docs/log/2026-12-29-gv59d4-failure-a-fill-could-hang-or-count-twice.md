---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/timeline-tables.test.ts
  - packages/core/src/plane/timeline-table.ts
supersedes: none
---

**What.** Three states of a log broke the fill of the timeline's tables. A run of missing seqs longer than a batch made it turn for ever, at every open. A head row made again by an older Engram's rebuild had no mark while the tables were full, and the next fill counted everything twice. An older Engram's rollup left the guards' totals as they were.

**Why.** Each batch was a stretch of seqs, no mark was read as empty tables, and an older rollup tells the totals nothing.

**Result.** Found by the review; the rollup by looking further. A batch is a number of events. A fill from no mark empties the tables first. The rollups the totals follow are counted and compared. No turn that moves nothing is repeated.

**Consequence.** A generated test does each of these to a log and compares every total after each step.
