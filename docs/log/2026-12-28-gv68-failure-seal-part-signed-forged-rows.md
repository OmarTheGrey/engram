---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV68
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/walk.ts
  - packages/core/test/unit/log/cut-forged.test.ts
supersedes: none
---

**What.** A seal in parts could sign forged content that nothing noticed afterwards. The card's review showed it on both backends.

**Why.** A later part checked only that its entries' leaves still linked. A leaf commits to an item's content, provenance and attestation without holding them, and a rolled-up read's leaf is its stub's own word. A row changed after part 1 and put back after part 3 was in part 3's signed file.

**Result.** The first walk now keeps digests of every row, and a part compares the rows it copies. An erasure or another cut in between makes the run walk the log again. Five changes, put back or left, with and without an erasure, are refused before their part. With the comparison taken out, 21 of these tests fail.

**Consequence.** Rollup parts were not affected: a read's whole body is in its leaf.
