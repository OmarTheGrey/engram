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

**Why.** The card's review sealed and verified items of a megabyte each.

**Result.** Before, by the review: verifying 500 such items ended a 256 MB heap, and sealing 1,500 peaked at 2.6 GB. A page now ends at four million characters too, its sizes asked first without reading the text. After, on 1,500 items of a million characters: a 256 MB heap verifies them at a peak of 239 MB, and sealing them peaks at XPEAK. A test seals, verifies and rebuilds 280 items of half a million characters in a 96 MB heap. No file's bytes changed.

**Consequence.** A file of 67 million characters is still held whole while it is written, and a projection's snapshot up to its cap of twice that. A cut over wide items needs that much whatever the log's length.
