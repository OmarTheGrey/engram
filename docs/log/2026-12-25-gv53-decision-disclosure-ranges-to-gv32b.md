---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - docs/tasks/GV32b.md
supersedes: none
---

**What.** Card GV31's disclosure ranges, which cap an event's and an item's `schema_version` at 2, are left for card GV32b.

**Why.** The plane writes no version 3 record unless a caller gives one, and card GV32's final review assigned that case to GV32b: either it clamps a record to the lowest version that holds it, and the ranges stay as they are, or it writes `policy_sha256` on version 3 events, and the ranges must move together with a constraint for that field. Widening the ranges alone now would declare a field no answer carries. Under the lead's delegation of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Result.** No change to disclosure.ts.

**Consequence.** GV32b's builder reads this entry with its card.
