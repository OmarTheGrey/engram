---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/diff.test.ts
supersedes: none
---

**What.** The first version of the diff's property failed its own coverage guard: no generated history reached a changed item.

**Why.** Each write drew a random validity window and a retirement half the time, so few items were readable at both points.

**Result.** Validity bounds are now open three times in four and a rewrite retires one time in four; the property passes at 40 runs and at 200, and fails when the diff stops withholding versions.

**Consequence.** None beyond the generator.
