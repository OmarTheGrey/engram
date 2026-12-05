---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW3
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - packages/core/src/policy/promotion.ts
  - packages/core/test/unit/plane/grant-on-candidate.test.ts
supersedes: none
---

**What.** With a grant live at the acceptance, an owner alone never accepts her own candidate: a held one goes to a reviewer who does not own it (card E9.9b), any other is refused under `engram/promote/owner-grants`, "remove its grants, accept it, then grant again".

**Why.** The review of card TW3 found three write routes to the release the grant rule closed: a first write carrying a grant, a rewrite adding one, and an active granted item rewritten to a candidate.

**Result.** Closing them at the acceptance covers every route at once and leaves the write path, which ADR 0049 uses for held items, as it is. Rejected: refusing the writes, which would break that path.

**Consequence.** ADR 0049's amendment of 2026-12-05 extended; the oracle's `promotionPermitted` follows.
