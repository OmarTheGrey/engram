---
date: 2026-12-02
author: claude-agent
type: change
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/promotion.ts
  - packages/core/test/unit/plane/owner-accepts.test.ts
  - "make test-one T=packages/core/test/unit/plane/owner-accepts.test.ts"
supersedes: none
---

**What.** Review finding E99B-2: the owner's refusal of a held item with live grants no longer counts them. Its reason reads "item ... carries at least one live grant and the injection screen held it (...)", or the content guard, where it read "carries 1 live grant".

**Why.** A member of the person scope who is neither owner nor grantee is shown the deny event, and RD1 shows such a viewer no grant (`docs/log/2026-12-01-e9-9b-change-screen-holds-with-grants.md` added the screen's case of the count). Dropping the count inside `promotion.ts` is smaller than a new clause pattern in `visible.ts`, which is outside the card's files, and the owner knows their grants.

**Result.** A new case with two live grants: Lee is shown the event with the reason whole, no digit before "live grant", no grantee named. Restoring a count fails it. owner-accepts.test.ts: 31 of 31.

**Consequence.** The guard hold's refusal (review E99-2) reads the same way.
