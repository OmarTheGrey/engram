---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW3
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/grant-on-candidate.test.ts
  - packages/core/src/policy/promotion.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** With only the grant route closed, a `Plane.write` by the owner could still store a candidate in her own person scope carrying a live grant, and her acceptance then released it to the grantee.

**Why.** Card TW3 decides the grant change only; the write path is left as it is, since ADR 0049's amendment of 2026-12-03 sends a held item with a grant through it to a reviewer.

**Result.** The acceptance test writes such a candidate (`status: candidate`, a grant to `person:kim`) and the write lands; `evaluatePromotion` refuses the owner's acceptance of a carried live grant only when a guard or the screen held the item.

**Consequence.** Closed in the same card by its review fix pass: the owner alone never accepts such a candidate (`engram/promote/owner-grants`); the backlog row is marked fixed.
