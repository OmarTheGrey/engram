---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/timeline-tables.test.ts
  - packages/core/src/plane/timeline-table.ts
supersedes: none
---

**What.** A timeline test failed once in three cards' runs on trees before #423, and passed when run again. Each time the log's totals were not yet whole; no page or count was wrong.

**Why.** An asking fills an older log's totals for at most 200 ms. The fill then read the process's own clock, and the test took one asking for enough.

**Result.** On 1fb3c9140 a pause of 1 ms a statement gives that state, on both backends. On 488578abc pauses up to 16 ms do not: with no timer given a fill goes by numbers. With the real timer and pauses up to 6 ms, 600 logs were ready after at most 7 askings; none moved nothing, no error was swallowed.

**Consequence.** The product is sound. New tests hold answers while the time runs out, under a hostile timer, and with another's append beside each statement.
