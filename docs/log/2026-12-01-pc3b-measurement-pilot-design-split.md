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
supersedes: docs/log/2026-12-01-pc3b-measurement-pilot-design-checks.md
---

**What.** The pilot design row with H4's spare share moved to H1, MANIFEST row `research/results/h1-pilot-design.json`: a cost estimate with no model called.

**Why.** The lead's answer "H4's spare share to H1".

**Result.** Total 16.83 to 249.86 high. H1, seed 1: 216 GateMem items (145 violation), 38 MEM-INV-Bench cases, the smoke run and B1 on terra, 31.43. H4, seed 1: 39 items, 3.97. H2, seeds 1 to 3: 199 questions, 49.96. H3, seed 1: 39 states, 31.82. H5: 20 tasks, replay at seeds 1 to 3, 132.67. Caps: 31.44, 35.41, 85.37, 117.19, 249.87, the last the programme cap. COUNT=1: pilot-h1 1,016, pilot-h1-smoke 50, pilot-h1-b1 150, pilot-h2 1,791, pilot-h4 117 sessions; pilot-h3 2,476 calls.

**Consequence.** Cards PC5 to PC9 run these configs.
