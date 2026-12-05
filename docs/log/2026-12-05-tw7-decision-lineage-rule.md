---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW7
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/twin/slots.test.ts
  - packages/core/test/property/slots.test.ts
  - docs/decisions/0063-the-employee-twin.md
supersedes: none
---

**What.** The person's keyed write names a predecessor in its lineage only when that predecessor never held model, compaction or external content (`heldUntrusted`); an untrusted one is closed with no link, the link written into both events' reasons. An agent's proposal names what it would replace in its lineage. Decided by the orchestrating session.

**Why.** The held-untrusted rule follows lineage, so L6's link would make the person's correction of a guess ungrantable for good.

**Result.** The acceptance test grants the correction and is refused on the guess; the property's walk finds no trusted fact naming a tainted item. A proposal is model content, never granted, so its lineage taints nothing new, and it lets the profile and an accepted proposal's L6 plan name what it replaces.

**Consequence.** Card E2.15's rule is unchanged; ADR 0063 amended.
