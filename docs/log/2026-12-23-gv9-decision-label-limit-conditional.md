---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV9
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/log/chain.ts
  - packages/core/test/unit/receipt.test.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The receipt names the label in a limit of its own, added only when the offboarding erased a labelled item: an event its chained manifest names as redacted whose chain entry commits to `sensitivity` or `category`. The fuller report wording stays in `offboard.ts`'s `not_reached`, which no verifier rebuilds.

**Why.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). As the review recommended, a flag like card TW40's `declaredBefore`. The chain entry keeps a label commitment after the erasure drops the part, so issuer and verifier read the same answer from the chain the receipt binds. Schema version 2 was rejected as the signal: such an item may hold no label.

**Result.** Tests on both backends: none erased, the earlier limits; one erased, one more, whose removal fails at `record`.

**Consequence.** Presets unaffected.
