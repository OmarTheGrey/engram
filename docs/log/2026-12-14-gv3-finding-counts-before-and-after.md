---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV3
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/count.test.ts
supersedes: none
---

**What.** Rows read and statements per call, medium preset, the X15 workload on SQLite, before and after card GV3. At 100 items: allowed write 305 rows, 17 statements, then 5 and 17; denied write 102 and 6, then 3 and 7; read 202 and 16, then 105 and 30; read by id 202 and 7, then 6 and 11. At 2,000 items: write 6,005 then 5; denied write 2,002 then 3; read 4,002 then 2,005; by id 4,002 then 6. With 1,000 more items out of the reader's reach: write 3,305 then 5; read 2,202 then 105. After 50 reads, a write read 355 rows; now 5, as before them.

**Why.** The card asks for them. A read reads its reach once; its new statements count each returned item's read.

**Result.** `count.test.ts` asserts these and the bounds under every preset.

**Consequence.** Latency is not measured here; the baseline comes first.
