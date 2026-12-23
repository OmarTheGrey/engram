---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/core/src/log/merkle.ts
  - packages/core/test/unit/log/merkle.test.ts
supersedes: none
---

**What.** The chain walk recomputed `merkleRoot` over every leaf so far at each cut, so a walk cost entries times cuts, and each stored or held checkpoint was rebuilt from a slice of the leaves. Not on the guard path, but a card about scale should not grow quadratically.

**Why.** The frontier helpers existed in `merkle.ts`; the walk did not use them.

**Result.** A `TreeBuilder` kept while walking gives a cut's root in O(log n); `rootsAt` gives every checkpoint's root in one pass. A unit test checks both against `merkleRoot` at every size. Not measured: no latency run this round.

**Consequence.** Each rollup still walks the chain twice (before, and again before the commit), by design; a later card may reuse the first walk.
