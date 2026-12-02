---
date: 2026-12-02
author: claude-agent
type: finding
card: ERASE-RES
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** Card E9.14's receipt (merged as #210) states, for any store with a history of its own, that the erasure does not reach it and the erased records stay there; for a Letta store behind its sealing wrapper under shred, that history now holds those records only sealed under the shredded key.

**Why.** Found while merging main into this branch; the offboarding report says the sealed case since this card's fix pass (ERASE-RES-5), and the receipt's limits are computed from the target and the mode alone.

**Result.** The receipt's statement stays true (the bytes are there) but understates what the shred reaches. Changing it changes the signed receipt's limits, which a verifier recomputes, and card E9.14's row; left out of this card's scope.

**Consequence.** A later card can add the sealed and shredded case to `receiptLimits`, as its copies line already does.
