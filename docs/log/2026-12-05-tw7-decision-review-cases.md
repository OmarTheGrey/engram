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
  - packages/core/test/unit/twin/slots.test.ts
  - docs/decisions/0005-bi-temporal-validity.md
supersedes: none
---

**What.** A keyed write whose predecessor card L6 would send to review writes nothing and records one deny event under `engram/twin/slot/review`, naming each predecessor and L6's own reason; decided by the orchestrating session under the lead's words of 2026-12-05.

**Why.** L6 reviews a predecessor that starts at or after the new fact, or outlasts a bounded one. Writing the new fact anyway would leave two open windows in a single-valued slot, the stale exposure the card exists to end.

**Result.** Each predecessor is weighed alone (`proposeSupersession(next, [one])`), so L6's clash rule, which assumes one close per plan, does not hold back the healing of a slot two plain writes already crowded. A new fact the gate holds as a candidate closes nothing, as L6 rules. ADR 0005 amended.

**Consequence.** Rejected: writing and marking the slot, which breaks the property.
