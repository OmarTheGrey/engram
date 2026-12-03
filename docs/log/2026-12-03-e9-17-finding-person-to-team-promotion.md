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
  - docs/decisions/0026-promotion-corroboration-and-review.md
supersedes: none
---

**What.** Under the Knowledge profile, a `promote` from a person scope into the team asks and is never approved, on one machine or many; the owner's move into the team is the path that works.

**Why.** A reviewer must be a member of the item's own scope who does not own it (ADR 0026), and a person scope has one member, its owner: a teammate is refused as no member of the source scope (`engram/promote/membership`), the owner as the owner (`engram/promote/reviewer`). Review E917-4 corrected this entry's first version, which missed the owner's move.

**Result.** Pinned on the real Plane: both refusals, then the move landing a team candidate under the same id and a teammate's approval allowed, the report zero.

**Consequence.** Settled by `docs/log/2026-12-03-e9-17-decision-person-to-team-path.md`; the ask's reason is a backlog row.
