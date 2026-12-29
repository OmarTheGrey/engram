---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/store-marks.test.ts
  - packages/core/test/property/store-pass.test.ts
supersedes: none
---

**What.** The tests of card GV59d3 passed on their first full run. Twelve faults were then planted one at a time, and seven went unseen.

**Why.** One was run against a test not meant for it. Four showed weak tests: one compared too little of what was saved, one held the slower process at the wrong moment, one never put an old row back, and one relied on a case random histories seldom make.

**Result.** Those four tests are mended and all five faults are caught. The last two cannot be told apart by any single process: after an adoption has judged a record, the check they remove always answers the same.

**Consequence.** A property that agrees with its reference from the start is not evidence until a fault has been put before it.
