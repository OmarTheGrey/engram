---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/core/test/property/slots.test.ts
supersedes: none
---

**What.** The review found that the slot's owner followed the actor's id, so the person's import actor `import:<person>` got a slot of its own: a second open fact that read as hers.

**Why.** The first form set the item's owner to the actor's id.

**Result.** The slot's owner is now the person the actor is, or whom its import actor imports for (`slotPerson`); an import's fact for an occupied slot is a proposal like anyone else's; an actor that is neither is refused before the log is touched. The property now draws import writes too, and an import's proposal names in its lineage only predecessors that never held untrusted content, so a trusted proposal stays grantable.

**Consequence.** Card TW22 and the other ingestion cards write facts as `import:<person>` through this rule.
