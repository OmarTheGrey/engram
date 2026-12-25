---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/principal.ts
  - packages/core/test/unit/plane/index-rank.test.ts
  - packages/core/test/unit/log/snapshot.test.ts
supersedes: none
---

**What.** The merge step rebased GV7 onto origin/post-dogfood f1a4b3eb7 (GV19, GV29 and GV51 merged since). In read.ts, GV51's pool (asked by id, `hits` per item) takes GV7's liveness, times and fetch limit, and GV7's walk under the deadline ranks indexed items by GV51's `totalFromHits`, components built for the shown only. GV51's `consistently` takes GV7's `left`: its lock fallback is `boundedTransaction`; a read snapshot reads no time. Two base tests meet GV7's signatures: `fetchIndexed` takes times, and index-rank's oracle orders by the filter's liveness.

**Why.** Both cards rewrote the indexed fetch, the rank and the reach's lock fallbacks.

**Result.** Logic changed beyond the mechanical in those three joins; the churn test's failure entry of this date is the fourth. No migration, no new ADR. Pilot-run code edited: packages/core/src/plane/read.ts, packages/core/src/items.ts, packages/core/src/plane/principal.ts. Registered bytes: the gates entry of this date.

**Consequence.** None beyond the card.
