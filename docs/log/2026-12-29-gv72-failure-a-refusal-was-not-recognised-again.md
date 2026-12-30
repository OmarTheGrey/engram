---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/content-hash.ts
  - packages/core/test/unit/content-hash.test.ts
supersedes: none
---

**What.** In the first build a store record nested 1,200 levels deep was refused again at a later read.

**Why.** A refusal is recognised by a hash of the record. The hash recursed, and whether it ran out of stack at a depth depended on how warm the code was, so one record had two hashes.

**Result.** The test that adopts twice caught it. Content deeper than the gate takes is now walked without recursion, and gives the form the recursion gave, held by a generated test; past 2,000 levels a record is named by a digest of its structure.

**Consequence.** Depth is decided by counting, nowhere by catching an overflow alone.
