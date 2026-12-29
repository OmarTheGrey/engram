---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/kept-plans.test.ts
supersedes: none
---

**What.** A session could be made to keep more than the 64 statements it is bounded to.

**Why.** A name whose read failed is in doubt, since the server may have kept it before the failure. It was put aside and not counted.

**Result.** Found by reading, in the review. Names in doubt now count, once, and one that was known before it failed is no longer counted as known. A read past the bound goes unnamed, as before. A test fails ten reads and then asks for 64 more.

**Consequence.** No guard's own read is known to fail so, and the bound was there for what is not known.
