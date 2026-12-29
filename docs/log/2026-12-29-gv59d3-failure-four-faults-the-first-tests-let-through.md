---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/store-marks.test.ts
  - packages/adapters/test/conformance/suite.ts
  - packages/adapters/test/conformance/broken.ts
supersedes: none
---

**What.** The review planted four faults that every test let through: the second dropping of marks at an erasure's report, marks kept while a scope is erased, a refused erased record never tried again, and a retired item's words let in under a new id.

**Why.** The tests held each rule only where it was easy to see, and none ran a pass in the middle of an erasure.

**Result.** Each has a test of its own, and each fault is now caught. One needed two guards removed together. A new conformance case had the same weakness: it compared two stamps that a broken store both gave rightly, and the broken store written beside it showed that at once.

**Consequence.** A test for a guard is written with the guard taken out first.
