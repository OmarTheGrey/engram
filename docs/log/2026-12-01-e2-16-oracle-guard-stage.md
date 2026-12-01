---
date: 2026-12-01
author: claude-agent
type: change
card: E2.16
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/unit/oracle.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** The oracle knows the content-guard stage (`guardOutcome`), and a new test of invariant 2 runs writes under policies with the guards off, in review or in block: no write the oracle's stage denies lands, and none it holds lands active.

**Why.** The invariants said nothing about a policy with the guards on (finding of card E2.9), which proposals P1 and P2 need before registration.

**Result.** Eight oracle unit tests; the property test passes 1,000 cases with every guard counter above its floor. Mutations: dropping the ref from the plane's scan fails it (a ref-planted key landed under block), and landing a review hold active fails it.

**Consequence.** `make test-invariants` covers a guard-on policy; invariant 2's own test and its draws are unchanged.
