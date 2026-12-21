---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/projection-seam.ts
  - packages/core/test/helpers/projection.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
supersedes: docs/log/2026-12-14-gv3-decision-oracle-seam.md
---

**What.** The oracle seam moves to `projection-seam.ts`, which the package does not export, and its registration to the test helper. It now carries the read's whole reach: the snapshot (`reach`) and the look under the lock (`now`: live items, out-of-reach count, the restated match), a read by id's reach, retention's inputs, retired content and the head. The oracle implements each with the base's code verbatim: the whole projection read before the search, `current()` fed that whole projection, retention handed every item and never skipped.

**Why.** The review's finding 1: both paths shared the new `current()`, so the oracle could not see the decision it moved. The search for other shared code found two more: the budget check's skip and the budget refusal's narrowing, now inside the indexed read alone (`scopeRetention`'s `within`).

**Result.** The oracle test passes with two new during-search cases.

**Consequence.** None.
