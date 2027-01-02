---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/timeline-table.ts
  - packages/core/test/unit/log/cut-heap.test.ts
supersedes: none
---

**What.** A rebuild of a log with 120 items of half a million characters ran out of a 48 MB heap once it also filled the timeline's tables.

**Why.** The fill read 500 event bodies at a time, however wide: card GV68's fault, made again.

**Result.** Found by that card's own test in the whole core suite; none of the timeline's own tests held a wide event. The fill now asks the sizes first and reads a page of at most 500 events and four million characters, as every other pass over the log does.

**Consequence.** The condition that a fill's memory is bounded is held by a test with a small heap.
