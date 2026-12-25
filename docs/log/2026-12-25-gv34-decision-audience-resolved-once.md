---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV34
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/audience.ts
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/audience-work.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** The review's fix, with one change. It asked for the grants of every member; the build seeks those of a few witnesses: members chosen so that each scope not everyone reads is one some witness does not read. An item there needs a grant for every such member, so it names a witness.

**Why.** A thousand members would be about twenty thousand index seeks and the bodies of everything granted to any of them. One team's channel needs one witness; at most one more than the scopes of the member who reads fewest.

**Result.** Over 60 seeded cases (12 on Postgres), on every path, the answers and the log equal those of the item-by-item judgement on card GV3's unindexed reads, and exactly what the oracle admits; nine planted defects each fail the test.

**Consequence.** New statements are in `GUARD_PATH`, planned on both backends.
