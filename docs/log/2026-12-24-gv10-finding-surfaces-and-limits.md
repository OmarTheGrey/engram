---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/withheld.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/property/timing-parity.test.ts
  - packages/core/src/plane/confirm.ts
supersedes: none
---

**What.** Corrected in the fix pass: confirm's `subjectOf` called `unlessHeld` without its policy, so a confirmation leaked a hidden item's owner and scope; the policy is now a required argument of both, and every caller (lints, findings, the scope diff, scopes, export, procedures, approvals, confirm, grants, person acts) keeps an item above clearance as unknown, and a viewer's audit counts leave it out (counting rule 4). Outside the parity claim: a store's own search (it holds such items, the plane skips their hits), a read by id of a hidden id, and events landing between resolve and the lock.

**Why.** Recording what the twelfth invariant and the parity arm cover.

**Result.** The property and the arm pass on SQLite; both fail when the filter or the reach condition is removed (checked by hand).

**Consequence.** Noninterference over clearance is this card's: the fix pass adds the kit's above-clearance pairs.
