---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/principal-snapshot.test.ts
  - packages/core/src/events.ts
  - packages/core/test/bench/count.test.ts
supersedes: none
---

**What.** Four first forms failed. The property chose a write's version from the cached log after applying it there, so the second log got version 2; the lock test read the counts on the raw handle, not the wrapper the plane held. The epoch row first existed only after a reach-changing event, so a log of reads alone was untrusted and the property's hit model failed. The snapshot first required the very policy object, so a plane built per call never hit.

**Why.** Test bugs in the first two; a design that missed a case in the last two.

**Result.** Each call is planned once before either log runs it; counts are read on the plane's handle; the first event writes the row; the key holds the policy's content. A mutation (an update left unclassed) fails the property at once.

**Consequence.** The decisions are in their own entries.
