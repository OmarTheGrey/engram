---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/test/unit/oracle-reach-clearance.test.ts
  - packages/core/test/unit/plane/audience.test.ts
supersedes: none
---

**What.** Rebased onto card GV53, this card gave a wrapped copy of the oracle's reach where neither clearance nor an audience applied, and card GV53's test, which expects the oracle's own object, failed every time. The agent building card GV21 on this branch found it.

**Why.** Both cards changed the same lines of `reachOf`. The resolution kept card GV53's withholding and lost its early return, since the audience is known only at `now`. No core suite had run on that tree, and the review list did not name the loss.

**Result.** The reader is told beforehand whether an audience is named, so the early return stands. A new test holds that the audience still narrows over the oracle reads. The product's own reach was never affected: the oracle reads are test-only.

**Consequence.** After a rebase the unit files of every changed module run first.
