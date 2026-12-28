---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV68
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/pages.ts
  - packages/core/test/unit/log/cut-heap.test.ts
supersedes: none
---

**What.** The memory of a check or a cut was bounded by 500 rows, not by what they hold.

**Why.** The review sealed and verified items of a megabyte each.

**Result.** Before, by the review: verifying 500 such items ended a 256 MB heap, and sealing 1,500 peaked at 2.6 GB. A page now ends at four million characters too. After, on 1,500 items of a million characters: a 256 MB heap verifies them. Sealing them needs a heap of 512 MB and still peaks at 2.2 GB: the rest is the projection's check, which rebuilds every item in memory. A test seals, verifies and rebuilds 60 million characters of items in a 54 MB heap. No file's bytes moved.

**Consequence.** A cut's memory grows with what the projection's items hold, not with the log's length. Card GV49 keeps that copy off the disk, since it holds contents in plain.
