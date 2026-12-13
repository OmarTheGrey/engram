---
date: 2026-12-13
author: claude-agent
type: measurement
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/pilot_design.py --config research/configs/pilot-design.json --out research/results/h1-pilot-design.json --write-configs"
supersedes: docs/log/2026-12-07-pc10-measurement-pilot-design-fix-pass.md
---

**What.** MANIFEST row `research/results/h1-pilot-design.json` rerun on card PC11's roster and the lead's sizes: a cost estimate, no model called.

**Why.** The roster, the spend ratios, the sizes, the seeds and the ceiling changed.

**Result.** Total 9.72 to 99.22 billed dollars against a ceiling of 150, reserve 50.78. H1, all 2,218 GateMem checkpoints and 38 MEM-INV-Bench cases at seed 1, slice 300 at seeds 2 and 3: 2.94 to 21.09, cap 21.10. H4, 761 items on five members and 300 on Muse Glimmer 30B: 2.12 to 24.91, cap 46.00. H2, 500 questions, slice 100: 0.69 to 6.78, cap 52.78. H3, 238 states: 0.38 to 8.04, cap 60.82. H5: 3.59 to 38.41, cap 99.23. Sensitivities: M1 reasoning ignored 150.63; simulator reasoning 120.73; simulator on the judge 70.00. A second run gives the same bytes.

**Consequence.** `ENGRAM_SPEND_CAP_USD=99.23`.
