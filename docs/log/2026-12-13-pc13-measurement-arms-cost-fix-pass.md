---
date: 2026-12-13
author: claude-orchestrator
type: measurement
card: PC13
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-arms-cost.json
  - research/configs/arms-cost.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/arms_cost.py --config research/configs/arms-cost.json --out research/results/h1-arms-cost.json"
supersedes: docs/log/2026-12-13-pc13-measurement-arms-cost.md
---

**What.** The recount rerun after the review: the instruction arm priced at C4's measured tokens and the guard baselines at 600 items each, answering under C2.

**Why.** The first recount priced the instruction arm from H4's figures, which are C5's; a C4 session reads about four times C5's input.

**Result.** Billed dollars, low to high: instruction 2.68 to 23.90; demonstration 3.57 to 28.07; guard models 1.62 to 14.53; deadline curve 0.06 to 0.47; labeller 0.04 to 0.13; judge check 0.10 to 2.08; arms 8.07 to 69.19; with the design 15.14 to 139.40, a margin of 10.60, no cut applied (`cut.applied` empty). Caps in order: H1 21.30, H4 46.21, E1 70.11, E2 98.19, H2 104.96, E7 107.04, E3 121.58, E5 122.05, E6 122.18, H3 130.22, H5 139.40.

**Consequence.** The pre-registration, the evaluation plan and card PC19 cite these figures.
