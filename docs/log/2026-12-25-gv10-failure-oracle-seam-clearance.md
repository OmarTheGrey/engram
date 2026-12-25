---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/projection-seam.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** Under card GV3's oracle reads (the test-only seam in `projection-seam.ts`), a read by id and a guard over candidates returned items above the reader's clearance: `reachOne` and `reachSome` passed the oracle the withhold alone, and `reachOf` the reach unfiltered, since the indexed path applies clearance in its statements.

**Why.** The seam's reads predate the card and take a withhold, not a ClearSql; the card threaded clearance into the indexed reads only.

**Result.** A unit test compares a read by id, a candidates guard and a read under the oracle with the indexed path; it failed (one and three items returned), and passes now that each override is given clearance as a withhold-shaped predicate composed with the withhold (`clearKept`, `eitherKept`), and the oracle reach's items are kept to what clearance names.

**Consequence.** No production path changes; an oracle run checks clearance at reach too.
