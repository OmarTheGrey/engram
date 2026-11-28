---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/unit/oracle.test.ts
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/property/stateful.test.ts
supersedes: none
---

**What.** The oracle learns two readings: `effectiveKind` caps an `import` source as the plane does, and `writeForbidden` also requires `import` admitted for an import writer; `floorProblem` does not judge a close (`isClose`, written apart with the strict content reading), and invariant 8 passes it the version before.

**Why.** Card E2.15: the invariants and the oracle must know every new rule. These are edits to the lead-owned invariants file and need a second reviewer, which the orchestrator assigns.

**Result.** `make test-invariants`: 20 of 20 pass; the oracle unit tests: 76 pass with the new readings. The E14-F3 relaxation (`ownersLaundering`) and the F3 gap are removed from the stateful model.

**Consequence.** If the reviewer disagrees, each reading is one function, easy to reverse with its test.
