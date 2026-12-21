---
date: 2026-12-21
author: claude-orchestrator
type: finding
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/count.test.ts
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: docs/log/2026-12-14-gv3-finding-counts-before-and-after.md
---

**What.** Rows returned (not rows read, which `guard-plans.test.ts` judges by plan) and statements per call, medium preset, card X15's workload on SQLite. Before card GV3, at 100 items: allowed write 305 rows in 17 statements, denied write 102 in 6, read 202 in 16, read by id 202 in 7. After its review: 5 in 17, 3 in 7, 116 in 23 (the columns of the 100 reached items, ten bodies), 6 in 11. At 2,000 items the write, denied write and read by id return the same; the read returns 1,900 more column rows and still ten bodies. A thousand items out of the reader's reach change no count; nor do fifty earlier reads. The first build's read: 105 rows, 30 statements.

**Why.** Its review asked for what is measured.

**Result.** `count.test.ts` asserts these, under every preset, and the bodies per read.

**Consequence.** Latency is not measured here.
