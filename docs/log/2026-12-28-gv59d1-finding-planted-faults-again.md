---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/hidden-work.test.ts
  - packages/core/test/property/guard-hits.test.ts
  - packages/core/test/unit/plane/guard-hits-bounds.test.ts
supersedes: none
---

**What.** Thirty-one faults were planted in the mended guard, the review's four as they were among them, and all are caught.

**Why.** The first seventeen were planted in code the fixes have since replaced, and none of them was one the review found.

**Result.** Seven are B1 to B4 in the forms the first build had: each fails the new parity property and a case of its own, though it changes no answer. Two of the others were first missed. One was a withhold's end compared by its day, not its instant. The other was a deadline that leaves granted items out and does not say so. No fault was in the source. A test of the bounds was added, and both now fail it. One plant broke the code outright and was planted again.

**Consequence.** All are caught on embedded Postgres too. The scripts are not committed.
