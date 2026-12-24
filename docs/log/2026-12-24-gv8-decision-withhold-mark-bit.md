---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV8
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/withhold-table.ts
supersedes: none
---

**What.** The log's withhold mark (`projection_head.withheld`) stays: a log that never held a withhold reads no withhold row, and one that did seeks the rows of the persons in reach on every read. Stated as one bit of the log as a whole.

**Why.** Dropping the mark would add a statement to every read on every log, moving card X15's and card GV2's counted statements and card TW11's stated promise that a log with no withhold runs as before. The bit says whether anyone ever withheld anything, never which item or whose, and it never changes back.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). The property adds hidden withholds only to a log already marked, and says why.

**Consequence.** Recorded beside the epoch's bit in the card, the code and architecture.md.
