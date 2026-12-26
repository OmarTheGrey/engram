---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/core/src/plane/store-change.ts
supersedes: none
---

**What.** The fix pass failed a test of card TW7: concurrent keyed writes on two handles left two facts of one slot open between two starts.

**Why.** The first store helpers made each store write settle a few ticks later, so two handles' writes met where they had not. The race is older than this card: on `gv10-round5`, with one handle's store two ticks slower than the other's, 2 of 16 cases failed the same way. Two handles ended one fact at once; the second end was refused as a conflict and never tried again.

**Result.** An end refused as a conflict is planned again on the item as it stands, at most three times. The test now draws each store's delay, and fails without the retry on both backends. The helpers return the store's own promise.

**Consequence.** A concurrency test varies its timing.
