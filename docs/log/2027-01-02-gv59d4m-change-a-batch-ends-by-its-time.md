---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/timeline-table.ts
  - packages/core/test/unit/plane/timeline-fill.test.ts
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
supersedes: none
---

**What.** A batch of the fill looks at the clock every forty-five events at most, and ends at 15 ms with its totals and its commit counted in.

**Why.** It was bounded by a number of events guessed from the batch before, so one stretch of slower events held the log for up to 209 ms, and a guard with it.

**Result.** Over 100,000 events on a busy PC: about 215 batches, 15 ms at the median, 17 ms in nine of ten, 28 to 53 ms at the 99th percentile, when SQLite moves its write-ahead log into the file. A test with a clock that the statements move holds every batch under 20 ms though the events become five times as slow half way.

**Consequence.** The middle size fills in about 20 s behind a server's answers.
