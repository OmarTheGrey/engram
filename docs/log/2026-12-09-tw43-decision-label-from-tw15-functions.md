---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW43
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin-ask.ts
  - packages/ui/src/twin-label.ts
  - packages/cli/src/twin-label.ts
  - packages/view/test/package.test.ts
supersedes: none
---

**What.** The label, stamp and trust words come from card TW15's own functions in `@engram/tag` (`twinEvidenceAnswer`, `TRUST_WORDS`, `twinName`), injected by each surface into `@engram/view`'s `twinAskView` as a `TwinLabelling`; the view prefers a labelled `answer` the route carries.

**Why.** The card said to stop if the route carried no label; the round 3 addendum overrode it: take the label from TW15's functions, never change the route (card TW17 owns it). `@engram/view` may import only the client's types (its package test), so the functions are handed in, as `knownItems` takes core's predicate. `packages/ui` and `packages/cli` gain `@engram/tag` as a workspace dependency; its runtime closure is typebox alone.

**Result.** No screen composes a label; the view throws on a missing label or one stamped for another read.

**Consequence.** When TW17's route carries `answer`, every surface shows it unchanged.
