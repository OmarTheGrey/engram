---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/src/visible.ts
  - packages/core/test/unit/plane/retention-review.test.ts
supersedes: none
---

**What.** The sixth check found that a viewer's audit statement still counted the events of an item withheld from it. The fifth pass hid them from the timeline, but the audit export filtered by `eventVisibleTo` alone, so its counts by decision, operation and rule moved with a withheld item.

**Why.** The timeline and the audit each had their own copy of the viewer filter, and I changed only one.

**Result.** There is now one shared predicate, `shownInLogOrder` in `visible.ts`. The timeline filters by it, and the audit statement and the scope diff count by it, so a viewer's audit counts equal its visible events. With no withhold in force, the output is byte for byte as before. A kit case calls `auditExport` as a member of the withheld item's scope, on both backends.

**Consequence.** Any surface that counts a viewer's events must call this predicate.
