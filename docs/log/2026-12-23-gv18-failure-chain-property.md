---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/chain.test.ts
  - packages/core/test/helpers/chain.ts
supersedes: none
---

**What.** With rollups among its operations the chain property failed twice. "head and genesis rewritten together" failed at `links`, not `checkpoints`: the test's `rehash` helper recomputed a stub's leaf from its body. "tail truncated, head rewritten" failed at `links`: a cut back past a rollup's boundary leaves its stubs.

**Why.** A rewriter with the code takes a stub's leaf from the stub; the helper did not. Dropping a boundary while its stubs stay is a cut `links` sees before the held checkpoint does.

**Result.** The helper and the link test read a stub's leaf from the stub; the truncation tamper also accepts `links`. Every tamper is still caught.

**Consequence.** None.
