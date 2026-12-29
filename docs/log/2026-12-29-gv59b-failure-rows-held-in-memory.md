---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/harness.ts
  - packages/perf/test/harness.test.ts
supersedes: none
---

**What.** For almost three hours of the baseline no finished cell was written to its file: 114 lines at 21:38, and still 114 at 00:06.

**Why.** Cells that are counted beside each other wait until six do. The harness wrote nothing while any waited, so two hook cells held back every route, tool, key and page after them. The orchestrating session found it by reading, while the run went on.

**Result.** Nothing was lost: six waited at 00:24 and 536 lines were there by 00:33. Now a cell with nothing to wait for is written as its part ends, so five at most are held. The test asks what a stop after each part would leave: 0, 0, 0, 0 cells before, 0, 1, 2, 3 after.

**Consequence.** A file that is said to be resumable is watched growing, not only read at the end.
