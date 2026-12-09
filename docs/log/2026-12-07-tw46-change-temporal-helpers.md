---
date: 2026-12-07
author: claude-agent
type: change
card: TW46
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
  - docs/absorbed.md
supersedes: none
---

**What.** Three pure helpers in core, ported from Graphiti at 736cc2a1 (Apache-2.0): contradiction between dated facts of one twin slot through card L6's proposals, stated time for plans and promises, and MinHash near-duplicate names (32 permutations, bands of 4, Jaccard 0.9).

**Why.** Card TW46: TW7, TW25 and TW26 need proposals that close an older fact only when windows overlap, keep a plan at its stated time, and flag duplicate names for review.

**Result.** The acceptance test passes, among its cases a property over 500 seeded runs: no close is proposed for a fact whose window does not overlap the newer one. Nothing writes; a later start goes to review.

**Consequence.** Pilot-run code changed: one export line in `packages/core/src/index.ts`. No registered path calls the helpers, so no registered byte moves and `make test-repro` is not needed.
