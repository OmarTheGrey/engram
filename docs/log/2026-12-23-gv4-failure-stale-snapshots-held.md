---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/events.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** The review found a snapshot was never dropped when a reach-changing event appended: only skipped, left until its actor resolved again or the map evicted it. A granted item is held whole. The probe, on SQLite under the twin profile: Dana wrote an item granted to Sam, content "SECRET-PLAINTEXT dana salary"; Sam read it (cached 1, rows 1); HR offboarded Dana, leaving 0 items in the projection, yet the handle still reported cached 1, rows 1, and after five reads by Lee cached 2, rows 1.

**Why.** The card and the module's comment said dropped; the code only compared epochs at a hit. No test held the map's contents to the epoch.

**Result.** Failing tests first (04f633e14): the property's held-snapshot check and two offboarding tests, both backends. Fixed in the next commit.

**Consequence.** Erased plaintext no longer outlives its erasure on the handle that ran it.
