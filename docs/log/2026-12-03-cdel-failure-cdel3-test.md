---
date: 2026-12-03
author: claude-agent
type: failure
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/conditional-purge.test.ts
supersedes: none
---

**What.** The write-back test first wrote back a fresh copy of the refused item, and the conditional delete answered "changed".

**Why.** The record the plane wrote differs from the raw item (fields the write gate sets), so its digest differed.

**Result.** The test writes back the record read before the purge, and passes.

**Consequence.** None.
