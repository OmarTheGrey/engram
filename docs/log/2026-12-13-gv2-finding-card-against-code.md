---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV2.md
  - packages/server/src/routes.ts
  - packages/core/src/plane/read.ts
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** Where the card and the code part. (1) A guard reads the whole projection twice (`currentItems` before and under the lock), so its rows read are twice the items plus five, as the harness's counting handle records: 2,005 at 1,000 items, 200,005 at 100,000, with 21 statements at every size. (2) The route table's summary of `POST /guard` still says the answer carries "each stage's time", which card GV1's fix pass removed (card GV23's to correct). (3) The card's step 4 runs the guard table by `MEASURE=1`; that also reruns card X15's suite, so `MEASURE=guard` runs the harness alone. (4) Beyond the card's file list: `packages/core/test/bench/guard-harness.test.ts` and `research/smoke/`.

**Why.** Read while building the harness.

**Result.** (1) is what cards GV3 and GV8 remove; the others are recorded here.

**Consequence.** Card GV23's next pass corrects the summary.
