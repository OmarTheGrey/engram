---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: H5
evidence:
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - docs/tasks/lead-decisions.md
  - packages/core/src/distill/validate.ts
supersedes: none
---

**What.** The lead answered card PC1's finding on 2026-12-01: "Replay at 3 seeds, fund from H1". Every candidate's replay, and the without-arm on the validation half, run at seeds 1, 2 and 3 (`replay_seeds`), the plane's admission gate exactly; H5 is funded under the design's rebalancing rule.

**Why.** The plane admits a candidate only on a replay at seeds 1, 2 and 3 (`REPLAY_SEEDS`), so a replay at seed 1 alone would admit nothing and C5 would equal C1.

**Result.** H5's replay grows from 115 to 345 sessions; its minimum costs 132.67 high (9.45 low). The rule takes 101.98 from H1, down to H1's own minimum, and the remaining 5.69 from H2, the next largest surplus.

**Consequence.** H1 runs its minimum at one seed; see the measurement entry.
