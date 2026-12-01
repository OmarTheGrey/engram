---
date: 2026-12-01
author: claude-agent
type: finding
card: PC1
chapter: limitations
pillar: research
hypothesis: H5
evidence:
  - research/results/h1-pilot-design.json
  - packages/core/src/distill/validate.ts
  - research/scripts/pilot_design.py
supersedes: none
---

**What.** H5's pilot design replays each candidate at seed 1 only, while the replay rule registered by lead-decisions item 63 runs every replay task on seeds 1, 2 and 3, and the plane refuses any other seed set.

**Why.** Found while writing H5's pilot paragraph: `h5_phases` multiplies replay sessions by the pilot's seeds, one, and `validatedPromotion` refuses a replay whose seeds are not `REPLAY_SEEDS`.

**Result.** `pilots.H5.sessions` gives 100 replay sessions with a candidate (20 candidates, 5 tasks, one seed). Through `Plane.promote`, no candidate could be admitted, so C5 would equal C1.

**Consequence.** For the lead before card PC9: fund the replay at three seeds within H5's share, or amend the pilot's replay; the pre-registration's H5 pilot paragraph records it as open.
