---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/promotion.ts
  - packages/core/src/policy/injection-screen.ts
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
supersedes: none
---

**What.** The owner can accept a screen-held `tool` or `document` item that carries a live grant, with no independent reviewer.

**Why.** ADR 0049 decision 5 assumed screen holds carry no grants, so `evaluatePromotion` checks live grants on guard holds only; `SCREENED_KINDS` includes `tool` and `document`, which may carry grants.

**Result.** By reading, not run: a grantee could read content the screen flagged once the owner accepts it, the leak finding E99-2 closed for guard holds.

**Consequence.** A follow-up of card E9.9 extends the check to screen holds with a test, and the oracle follows (backlog, card ADRC section).
