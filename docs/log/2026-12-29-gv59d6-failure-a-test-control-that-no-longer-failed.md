---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/log/cut-heap.test.ts
  - packages/core/src/projection-rows.ts
supersedes: none
---

**What.** The small heap tests of card GV68 failed twice on this slice's first forms.

**Why.** A replay parsed a page of events at once and held eight million characters of bodies, so 120 items of half a million characters each no longer fitted a heap of 48 MB. And a rollup that first held its file's rows as strings took a third more memory than before.

**Result.** A replay now holds two million characters, looks before each event and lets go of each text it has parsed. A rollup keeps its rows as bytes: its peak on the baseline's log is 577 MB, where it was 709 to 833. The test's control, one file for the whole range, no longer runs out of memory in making its cuts, only in reading a file back.

**Consequence.** The control says so. Memory is measured with each later change here.
