---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-work.test.ts
  - packages/core/test/unit/plane/index-rank.test.ts
supersedes: none
---

**What.** The implementation was drafted before its tests, against the testing convention's order. The tests were then written and shown red on the base sources (the six edited files restored from origin/post-dogfood for one run, then put back): 14 failed, the ranking oracle passing there as it should. The first green run failed one assertion of the new test: a changed item in the lock's `live` list is whole, not columns, as before the card, so the test compares ids.

**Why.** The design needed the code's shape settled before the counting tests could name what they count.

**Result.** The tests were committed alone first, then the implementation.

**Consequence.** None for the code.
