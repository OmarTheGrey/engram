---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference-kit.ts
supersedes: none
---
**What.** The review found `exportSubject` leaking through `report.derived.withheld` (another person's item whose lineage names the asker's) and `report.granted.withheld` (a grant to the asker already ended), undeclared and not closed by the option. The kit's hidden side had no lineage and no ended grant.

**Why.** Card RD2 counts an item outside the bundle that the subject may not ask for by id. The generator covered only acts with no link to the asker.

**Result.** The hidden side now generates `derive`, `expired`, `revoked`, `supersede`, `approval`, `fact`, `import` and `adopt` beside the earlier kinds. The property then failed on the report's counts and on a read's candidate and filtered counts (a grant to the asker that does not admit it). All are declared and removed under the option; `owned_elsewhere` is removed and marked as reached by no pair.

**Consequence.** The test file says which Plane operations the hidden side covers.
