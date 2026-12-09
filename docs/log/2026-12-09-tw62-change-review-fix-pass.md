---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/test/person-acts-review.test.ts
  - packages/core/test/unit/plane/person-acts.test.ts
  - packages/core/test/property/delegation.test.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
supersedes: none
---

**What.** Findings 1 to 7 of the review closed, test first. 1: a key an agent makes for its person is marked with its plan; its acts are attested delegated and named, and it may not mark its own notice seen. 2: delegation generator 8; decision 11 checked or narrowed. 3: an agent's seen mark leaves a notice listed as seen by the agent. 4: `asked` over HTTP is worded as the surface's claim. 5, 6: stale lines and document errors. 7: a key record names a held key; one notice per plan, reasoned; the judge words plans from the oracle's state; stale plans are real older ones.

**Why.** The review.

**Result.** Each finding has its entry beside this one. Also closed: an import as the person by anyone but that person (`engram/import/person`). The acceptance test follows finding 3.

**Consequence.** Three rule ids added to the dogfood report's list.
