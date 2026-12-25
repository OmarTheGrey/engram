---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/options.ts
  - packages/core/test/unit/policy/load-options.test.ts
supersedes: none
---

**What.** `purposes.forbid` stays refused by the loader, naming card TW20; NOT_BUILT_YET's purposes row now names that path alone, so `purposes.list` and `purposes.reach` load.

**Why.** A forbid entry states that a purpose may not read some scope levels at all, even through a grant, and card TW20 ties it to the no-evaluation rule, which is not this card's. Building half of it here would let a policy name a forbid the plane does not enforce.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** Card TW20 deletes the row when it builds the forbid entries.
