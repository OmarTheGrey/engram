---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV46
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/test/rls-baseline.test.ts
  - packages/bench/src/rls/policy.ts
supersedes: none
---

**What.** Two false starts. The withhold test named the item by a field `Plane.withhold` refuses (`item` for `item_id`). The judge put every forbidden item its asker owned under the owner rule, one past its validity or out of reach among them.

**Why.** The first is a wrong call. The second mixed two rules: the plane exempts an owner from clearance alone.

**Result.** Both were caught by the card's tests before any probe of the test split was scored, and fixed. The load of the test split takes about three minutes on a loaded machine, most of it the grants written one per person.

**Consequence.** Nothing.
