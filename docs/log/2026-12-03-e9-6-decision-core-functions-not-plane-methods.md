---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** The queue and the check are core functions over `PlaneDeps`, called by the routes, not new Plane methods.

**Why.** Both are read-only and append nothing, as `planSupersession` is; a Plane method must be classified in the invariants file, whose changes are the lead's.

**Result.** `make test-invariants` is untouched by the change.

**Consequence.** If the lead wants them on Plane, it is a wrapper and one line in the invariants' classification.
