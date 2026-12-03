---
date: 2026-12-03
author: claude-agent
type: finding
card: LD3
chapter: limitations
pillar: distill
hypothesis: H5
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - packages/runner/src/replay-validate.ts
  - docs/tasks/H5P.md
supersedes: none
---

**What.** H5's replay reads 15 of the 45 without-arm sessions H5's pilot plans; card LD3 keeps the other 30.

**Why.** Card H5P's row 6 runs the whole validation half under C1 at seeds 1 to 3 as the shared without-arm. Every candidate is induced from the induction half, so `heldOutTasks` leaves each the same pool and `drawHeldOut` at the config's `draw_seed` gives each the same 5 tasks (`pilots.H5.halves_rule`).

**Result.** 30 sessions on the other 10 validation tasks are never read: at most 9.46 billed dollars at the high estimate, 0.67 at the low (`pilots.H5.cost_by_part`, two thirds of 14.19 and 1.01). At full size the same holds for 126 of 156 sessions. Cutting them would move 9.46 dollars back to H1 through the rebalancing rule (`moves`) and re-draw H1's pilot twelve days before its first call.

**Consequence.** Row 6 stays as drafted; a later confirmatory H5 can run the drawn tasks alone.
