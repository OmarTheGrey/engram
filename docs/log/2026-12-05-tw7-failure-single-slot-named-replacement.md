---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/property/slots.test.ts
  - "make test-one T=packages/core/test/property/slots.test.ts"
supersedes: none
---

**What.** The first `proposeFact` replaced only the facts a caller named, even in a single-valued slot.

**Why.** It let a backdated write that named one older fact close it and leave a later fact of the slot open beside the new one.

**Result.** The property's first runs (120, then 1,500) passed; a mutation run, which changed nothing on this path but drew sequences again, shrank to five writes by Dana with `replaces` naming the first and a later fact overlapping. Fixed: a single-valued slot is replaced whole whatever is named, so the later fact goes to L6's review and the write is refused. The property then passed 2,000 runs, and kills three mutants (no review refusal, untrusted lineage, any source superseding).

**Consequence.** `test/unit/twin/slot-proposal.test.ts` pins the rule.
