---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
  - packages/core/src/items.ts
  - packages/core/src/plane/withhold-table.ts
supersedes: none
---

**What.** Card GV52's points left to this card. Row 12 (under a withhold, reachSome counted out of reach by reading the whole reach) and row 32 (the withholds read whole per read) are closed: the withheld rows are sought by the persons in reach, and a read by id or a guard over candidates counts withheld items by reading the reach in the withheld persons' scopes alone, then subtracting from the projection's count. Row 2 (the epoch's bit) is stated (gv8-decision-epoch-bit-stated).

**Why.** The card notes named the three.

**Result.** reachOne and reachSome run one statement more under a withhold and read far fewer rows; decisions and recorded counts unchanged.

**Consequence.** Nothing of GV52's left to GV8 remains open.
