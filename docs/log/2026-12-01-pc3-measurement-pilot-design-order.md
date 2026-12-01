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
supersedes: docs/log/2026-12-01-pc3-measurement-pilot-design-caps.md
---

**What.** The pilot design row after the verification's fixes, MANIFEST row `research/results/h1-pilot-design.json`: a cost estimate with no model called, on scripted session shapes.

**Why.** The caps rule now states that the pilots run strictly in order under the programme-wide cap, and that the caps assume an empty spend root.

**Result.** Only the rule text changed: total 17.27 to 249.42 high; H1 216 items, H4 81, H2 199, H3 39 states, H5 20 tasks; caps 82.79, 107.54, 157.50, 189.27 and 249.42. The runner configs are unchanged.

**Consequence.** None for the sizes.
