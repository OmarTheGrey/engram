---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV24
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/withheld-counts.ts
  - packages/core/test/unit/plane/withheld-counts.test.ts
supersedes: none
---

**What.** Clearance's cut per purpose and category is counted from the policy and the projection: the active items no clearance entry for the purpose reaches. The card said from the read events' reasons.

**Why.** A guard reads no partition above its asker's clearance (card GV10, timing parity), so no event can count what it cut, and counting on the guard's path would break the parity. Guards and those that found nothing do come from the events.

**Result.** The count is the floor of what clearance costs a purpose. A count from 1 to 4 is null, and so is the found-nothing count when the rest would be 1 to 4.

**Consequence.** "An auditor scope" is the `--stats-reader` actors, as no such scope exists in a policy.
