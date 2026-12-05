---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
supersedes: none
---

**What.** The review found that an agent could make the person's keyed write refuse for good: a model write through `POST /twin/facts` with a future `valid_from` into an empty slot appended an active guess, and the person's write then met `engram/twin/slot/review` until she retired the guess.

**Why.** Card L6 sends a predecessor that starts after the new fact to review, and the first form of the keyed write applied that to every predecessor, guesses included.

**Result.** Both ways closed: a fact by anyone but the person's own user-sourced act may not start after the call (refused before the log is touched), and the person's write ends any fact of the slot that is not her own confirmed statement, whenever it starts: closed when it started before, retired otherwise. A guess planted by a plain write with a future start is retired by her next keyed write (tested).

**Consequence.** None further.
