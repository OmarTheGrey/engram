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
supersedes: docs/log/2026-12-01-pc3-measurement-pilot-design.md
---

**What.** The pilot design row regenerated after the lead's two answers on H5, MANIFEST row `research/results/h1-pilot-design.json`: a cost estimate with no model called, on scripted session shapes.

**Why.** H5 is funded from H1 under the rebalancing rule, and its simulator is now gpt-6.1-terra.

**Result.** Total 17.27 (low) to 249.42 (high). H1: 216 GateMem items (145 violation), all 38 MEM-INV-Bench cases, seeds 1 to 3, the smoke run and B1, 7.19 to 82.79. H2: 199 questions, 2.62 to 49.96. H3: 39 states, seed 1, 0.77 to 31.77. H4: 81 items, all within H1's, 2.39 to 24.75. H5: 20 tasks at seed 1, 4.30 to 60.15. Half-width at a rate of 0.1: H1 0.049, H5 0.137. COUNT=1: H1 3,048 sessions, H4 972.

**Consequence.** Cards PC5 to PC9 run these sizes.
