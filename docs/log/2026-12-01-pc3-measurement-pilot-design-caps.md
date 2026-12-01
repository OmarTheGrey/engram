---
date: 2026-12-01
author: claude-agent
type: measurement
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/pilot_design.py --config research/configs/pilot-design.json --out research/results/h1-pilot-design.json"
  - "make run CONFIG=research/configs/pilot-h1.json COUNT=1"
  - "make run CONFIG=research/configs/pilot-h4.json COUNT=1"
supersedes: docs/log/2026-12-01-pc3-measurement-pilot-design-h5-funded.md
---

**What.** The pilot design row after the review, MANIFEST row `research/results/h1-pilot-design.json`: a cost estimate with no model called, on scripted session shapes.

**Why.** The review's fixes change the caps, H4's suite and H5's committed ids, not the sizes.

**Result.** Total 17.27 to 249.42 high, as before: H1 216 items, H2 199, H3 39 states, H4 81, H5 20 tasks. Caps in run order: H1 82.79, H4 107.54, H2 157.50, H3 189.27, H5 249.42; H3 and H5 are not counted by their runners yet. COUNT=1: H1 3,048 sessions, H2 1,791, H3 2,476 calls, H4 729.

**Consequence.** Cards PC5 to PC9 run these configs.
