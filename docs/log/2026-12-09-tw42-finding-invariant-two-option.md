---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW42
chapter: limitations
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** Invariant 2's oracle judges promotions with `procedures.person_content` (`promotionPermitted` calls `personContentProblem` over its own replay of the items), but no generator of the invariants suite draws a policy that sets the option, so the property never exercises it; only the unit and plane tests compare the oracle with the plane on it.

**Why.** The review asked whether the oracle's rule is exercised by the property.

**Result.** Left to the lead: drawing the option changes the invariant suite's generators, beyond this card's paths.

**Consequence.** A follow-up adds the option to invariant 2's policy draw.
