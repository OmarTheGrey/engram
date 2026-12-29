---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - packages/core/src/plane/store-marks.ts
supersedes: none
---

**What.** Invariant 1's walk across two handles runs a second time, over a store that says what changed in it. Both handles share the marks, and an adoption precedes every step. At the end a record of each scope is edited by hand, an adoption trusts the marks, and one that lists the whole store must then find nothing to do.

**Why.** Marks are shared between processes, so an erasure racing an adoption is where a wrong one would do most harm. The first walk's store keeps no marks.

**Result.** It holds over the usual 300 runs and 4,000 more on two other seeds. With the stamp comparison removed it fails on its first case. It does not see the other two guards removed; unit tests do.

**Consequence.** The invariants file is the lead's: this change needs a second reviewer. The first walk is untouched.
