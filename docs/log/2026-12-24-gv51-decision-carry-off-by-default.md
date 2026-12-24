---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/test/unit/plane/guard-work.test.ts
  - packages/core/test/property/timing-parity.test.ts
supersedes: none
---

**What.** The carry is a per-handle switch, `setPrincipalCarry`, off by default (a passed snapshot dropped as in GV4). The card's other parts stay on.

**Why.** GV8, merged meanwhile, requires a miss after a hidden write to cost the same whatever the hidden count. A carry reads every event since its shell's head, so its rows grow with hidden writes (`guard-work.test.ts` shows it); events cannot be filtered by scope, since a write records `scope_from: null` and some promotions none. The other parts do no hidden-dependent work. Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Result.** GV8's two parity properties pass; the GV4 property runs half its cases with the carry on.

**Consequence.** A scoped epoch, GV8's recorded way, would let the carry be on.
