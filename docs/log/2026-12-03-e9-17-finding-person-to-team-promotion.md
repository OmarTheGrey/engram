---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.17
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/dogfood-knowledge.test.ts
  - packages/core/src/policy/promotion.ts
  - docs/dogfood.md
supersedes: none
---

**What.** Under the Knowledge profile, a promotion from a person scope into the team asks and can never be approved, on one machine or many.

**Why.** A reviewer must be a member of the item's own scope who does not own it (ADR 0026; `evaluatePromotion`), and a person scope has one member, its owner. A teammate is refused as no member of the source scope (`engram/promote/membership`), the owner as the owner (`engram/promote/reviewer`).

**Result.** The test "a promotion asked from a person scope into the team waits for good" pins both refusals on the real Plane.

**Consequence.** The procedure proposes to the team by writing into it, which lands a candidate a teammate can review. For the lead: whether ADR 0026 means person knowledge to reach a team only by restatement, or a later card should let a member of the target review a widening from a person scope.
