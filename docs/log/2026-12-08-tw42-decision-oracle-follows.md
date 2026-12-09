---
date: 2026-12-08
author: claude-agent
type: decision
card: TW42
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/unit/plane/promote-replay.test.ts
supersedes: none
---

**What.** Invariant 2's oracle (`promotionPermitted`) now refuses a procedural candidate that the person-content rule refuses, judged over the oracle's own replay of the items; the invariants test file is not changed.

**Why.** Card TW42 says the oracle follows the new rule. The oracle calls the same pure check, since the measure is a definition rather than a decision to re-derive.

**Result.** The plane test asserts the oracle and the plane agree above and below the threshold. No invariant draw sets the option, so `make test-invariants` judges exactly what it did.

**Consequence.** `oracle.ts` is the lead's file: this change needs a second reviewer, as `docs/conventions/testing.md` asks. Drawing the option in invariant 2 is left to the lead.
