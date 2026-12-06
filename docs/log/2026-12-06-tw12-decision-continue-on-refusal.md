---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/grant-facet.ts
  - packages/core/test/unit/twin/grant-facet-cases.test.ts
supersedes: none
---

**What.** A facet grant's act goes on past a refused fact and stops at a thrown failure. Each planned fact is one `Plane.changeGrants`; a deny (stale version, source, candidate, any rule) is reported with its event and rule, and the next fact is tried. A transient store failure, which `changeGrants` rethrows after its deny event, ends the act there: that fact is `failed`, the rest `not_attempted`, and `stopped` says why.

**Why.** Each grant is its own consent to one fact (ADR 0063, decision 11), so one fact rewritten since the plan should not withhold the others the owner chose. A store that fails will likely fail again, as `writeClosures` stops (card L6).

**Result.** Tested: a stale fact refused while two are granted; a failure after one grant leaves granted, failed, not attempted, and a new plan shows the first as unchanged.

**Consequence.** The summary is item by item; the CLI exits 1 on any refusal.
