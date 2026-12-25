---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/deadline.test.ts
supersedes: none
---

**What.** On Postgres the deadline property met no fetch-stage cut in its runs (16, then 30), so its guard against vacuity failed while every assertion held.

**Why.** Few live items per draw, and a fetch cut needs more live matches than the limit before the rank stops.

**Result.** Stated examples run first on both backends (a fetch cut at the plane's limit, one by the deadline, a rank cut, the lock, an uncut call), at least 30 runs on Postgres; passes.

**Consequence.** None.
