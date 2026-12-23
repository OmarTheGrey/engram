---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
supersedes: none
---

**What.** At 39c1887d3 a guard over candidates matched each proposal to every item whose id equals it without regard to case. With two items `...00AB` and `...00ab` in one scope, a proposal in any spelling returned both, and the event's reason said "1 id proposed, 2 admitted". The plane's own parser refuses that reason (admitted above proposed), so readGuard and readCounts returned null on an event the plane had just written, and every consumer of them would treat it as foreign.

**Why.** Fix pass 1 tested an item stored in one case only; it did not consider two items that differ only in case, which the case-sensitive key allows on both backends.

**Result.** Found by the second independent review's probe. The new test failed on ea8bbcbb6 on both backends and passes with the fix.

**Consequence.** Superseding decision: 2026-12-23-gv52-decision-candidates-one-item-per-proposal.md.
