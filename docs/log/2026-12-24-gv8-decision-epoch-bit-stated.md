---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV8
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/test/property/timing-parity.test.ts
supersedes: none
---

**What.** Card GV52's row 2 (GV4's epoch leaks one timing bit) is stated, not partitioned. The epoch stays one number for the log; principal.ts, guard.ts and architecture.md state the bit.

**Why.** The bit says only that a reach-changing event appended since the asker's last resolve, never what or where; a miss rebuilds the asker's own reach, costing the same whatever is hidden (the property shows it). A partition by scope and grant holder needs a migration and a new invalidation rule under GV4's correctness argument, wider than this card. An operator can close the bit with `setPrincipalSnapshots(db, false)`.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** A follow-up card can partition the epoch; this card claims parity in the number of hidden items, not in hidden activity.
