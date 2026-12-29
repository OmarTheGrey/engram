---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/guard-hits.test.ts
  - packages/core/test/property/hidden-work.test.ts
  - packages/core/test/unit/plane/guard-hits-bounds.test.ts
supersedes: none
---

**What.** What the two random tests of this card never try.

**Why.** The review asked for it, since a property says nothing of a case it cannot meet.

**Result.** The comparison with the guard before draws five words, one of them not ASCII, and forces small limits rather than thousands of matches. It draws no question of more than sixteen words and no asker with more than 500 granted items, where the deadline's bound begins; a direct test holds both. The parity property draws no audience, deadline, purpose or batch, and grants by name only. It leaves out the two exceptions ADR 0076 states. Neither measures time.

**Consequence.** Supersession, a restore, a rolled-up and a sealed log, an upgrade's recount and a write that dies were missing too, and are drawn now. Each is counted, and none may be zero.
