---
date: 2026-12-03
author: claude-agent
type: decision
card: LD3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0026-promotion-corroboration-and-review.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** Under the Knowledge profile, material reaches a team scope by a write into it or by its owner moving the item there, approved by a teammate; a direct person-to-team promote is not the path: decision 8 of card LD3, the orchestrating session's, under the lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Why.** Card E9.17 found that a person-to-team promotion can never be approved: its reviewer must be a member of the person scope, whose one member is its owner.

**Result.** As ADR 0026 intends, the move keeps the id and lands as a candidate, which a teammate who did not write it approves in place. Card E9.17's fix pass writes this into ADR 0026 and `docs/dogfood.md`; this card records the row.

**Consequence.** Card E9.17's backlog row asks for a clearer ask reason.
