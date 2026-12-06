---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW12
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/grant-facet.test.ts
supersedes: none
---

**What.** The first run of card TW12's property failed after 24 cases on `{"facts":["granted"],"grant":"sam","remove":true,"rewrite":[],"late":true}`: it expected a fact filed after the plan to be listed as not planned.

**Why.** The property's expectation was wrong for a removal: a new fact carries no grant, so a removal has nothing to remove from it and the act's own plan does not list it as one it would change.

**Result.** The expectation now depends on the change (not planned for a grant, nothing for a removal); the property passes 120 runs with every guard met.

**Consequence.** None for the code.
