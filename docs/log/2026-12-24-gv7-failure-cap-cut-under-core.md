---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/explain-absent.ts
  - packages/core/test/unit/plane/explain-absent-guard.test.ts
supersedes: none
---

**What.** A review nit. On a plane with the core pipeline and a read limit, why-not for a guard called an admitted item that the pipeline's limit left out cap-cut (engram/guard/cap), though the guard's cap was never reached.

**Why.** The decision view showed the returned ids only, so anything admitted and not returned was taken for the cap's cut.

**Result.** The view now carries the ranked ids before the cap; an admitted item outside them is rank-cut (engram/read/rank-cut). A test (core pipeline, limit 1, k 5) failed first on both backends, then passed.

**Consequence.** None.
