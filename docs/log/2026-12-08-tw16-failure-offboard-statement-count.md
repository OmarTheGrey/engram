---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/test/bench/consent-counts.test.ts
supersedes: none
---

**What.** The first erasure of a leaver's questions read them with one query of the leaver's events, and `consent-counts.test.ts`, which counts the statements an offboarding runs, found 38 where it pins 37.

**Why.** The count is card TW40's guard that an offboarding's cost does not drift.

**Result.** The questions are now found in the projection read at the offboarding's mark, and the log is asked only for an item carrying the ask's ref and naming the leaver; the count is 37 again.

**Consequence.** None.
