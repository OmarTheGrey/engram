---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/approval-moves.test.ts
  - packages/core/src/plane/approvals.ts
supersedes: none
---

**What.** Under shredding, a member of a team was shown the request on an item its owner withholds.

**Why.** Dana wrote a fact into the team, withheld its facet, and moved it into her own scope while the request waited. What is sealed tells its facet only when opened. The list took an item it did not reach for one that had merely moved, and did not ask again.

**Result.** The database now says of each item whether its owner keeps any facet back, in a width that never changes. Such an item is opened and asked about before its request is shown. Before the card the answer was none, and it is again.

**Consequence.** The comparison had not drawn the case. It is a test by hand, in the clear and sealed, under either version.
