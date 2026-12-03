---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.17
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0026-promotion-corroboration-and-review.md
  - docs/dogfood.md
  - packages/core/test/unit/dogfood-knowledge.test.ts
supersedes: none
---

**What.** ADR 0026 is kept as it is: material reaches a team scope by a write into it or by its owner moving the item there (same id, a candidate) for a teammate to approve; a direct cross-scope `promote` from a person scope is not the path. ADR 0026 gains a dated clarification saying so.

**Why.** Decided by the orchestrating session under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"), option 1 of review E917-4: the smallest change, no rule moves, and P5-15 (a grant never moves an item) stays whole.

**Result.** `docs/dogfood.md` limit 2 and the daily steps name the move; a test pins it.

**Consequence.** If Twin or Govern later need a person-to-team review with provenance, an amendment of P5-15 is the route (option 2 of the review).
