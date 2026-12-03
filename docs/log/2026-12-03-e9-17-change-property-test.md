---
date: 2026-12-03
author: claude-agent
type: change
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/knowledge-landings.test.ts
  - packages/core/src/oracle.ts
supersedes: none
---

**What.** A property test drives the real Plane under the Knowledge profile with generated writes, rewrites, moves, promotions with and without review, grant changes and reads by three actors and every source, 150 runs, seeded (review E917-2).

**Why.** Nothing kept `landingProblem` agreeing with the plane: a new hold or a new lawful update in the gate would make every member's report count false violations.

**Result.** Every generated log reports zero violations, and every flipped refusal the oracle covers is flagged: in one run, 86 source and 114 class refusals, 225 candidates flipped active, 30 owner and 3 writer refusals of a promotion, beside 330 allowed writes, 34 approvals and 28 grants on candidates; a coverage guard requires each.

**Consequence.** The oracle's known gaps are not flipped and are named in its header.
