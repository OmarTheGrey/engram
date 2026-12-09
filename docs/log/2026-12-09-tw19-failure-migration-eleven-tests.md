---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/db/backends.test.ts
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/unit/dogfood-report.test.ts
supersedes: none
---

**What.** The first run of the core project failed ten tests: the offboarding's statement count (one more DELETE), `logEmptier`'s table fill, the Plane method list of invariant 1, the dogfood report's rule list, the offboarding report's side table rows in three tests and one golden, and an EBUSY on a temporary WAL file.

**Why.** Each test pins what migration 11, three new Plane methods and six rule ids change, by design.

**Result.** Each updated with a line naming card TW19; invariant 1's leak probe gains the voice lock's three methods for an outsider. The EBUSY passed on rerun.

**Consequence.** None.
