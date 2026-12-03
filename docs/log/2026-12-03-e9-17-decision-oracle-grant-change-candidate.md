---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.17
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/src/policy/grants.ts
  - packages/core/test/unit/dogfood-knowledge.test.ts
  - packages/core/test/property/knowledge-landings.test.ts
supersedes: none
---

**What.** `grantChangeProblem` in the lead-owned oracle now refuses a grant change only on a retired item, not on any item that is not active; one line changed and a header sentence added.

**Why.** The plane refuses a grant change only on a retired item (`evaluateGrantChange`, `engram/grant/status`), so the oracle counted a lawful grant on a candidate as a violation (review of card E9.17, outside the branch). In the Knowledge dogfood every team item is a candidate, so a member's grant on one would show as a false violation.

**Result.** A test grants a team candidate through the real Plane and the report counts zero; the property test grants 28 candidates with none counted. `make test-invariants` passes unchanged: a more permissive oracle line cannot make an invariant draw fail. Second look needed.

**Consequence.** A grant change on a retired item is still a violation, as `dogfood-report.test.ts` pins.
