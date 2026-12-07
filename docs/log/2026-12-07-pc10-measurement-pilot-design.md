---
date: 2026-12-07
author: claude-orchestrator
type: measurement
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/pilot_design.py --config research/configs/pilot-design.json --out research/results/h1-pilot-design.json --write-configs"
supersedes: docs/log/2026-12-03-ld3-measurement-pilot-design.md
---

**What.** MANIFEST row `research/results/h1-pilot-design.json` rerun with M1 on Flash at `deepinfra/fp8`: a cost estimate, no model called.

**Why.** Card PC10 moved M1; the design prices M1 from the roster and spend-ratios.json.

**Result.** Total 34.05 to 226.53 billed dollars, high, against the budget (was 16.83 to 249.86). H1, seeds 1 to 3: 1,154 GateMem checkpoints and 38 MEM-INV-Bench cases, 21.07 to 96.29, cap 96.30. H4: 39 checkpoints, 0.38 to 3.97, cap 100.27. H2, seeds 1 to 3: all 500 questions, 3.70 to 26.65, cap 126.93. H3, seeds 1 to 3: 238 states, 1.78 to 24.96, cap 151.89. H5: 20 tasks, 7.12 to 74.65, cap 226.54. Moves: 49.65 from H1 to H5. Sensitivities: M1 reasoning ignored 323.04; simulator reasoning 269.54. The sha256 is in the MANIFEST row; a second run gives the same bytes.

**Consequence.** `ENGRAM_SPEND_CAP_USD=226.54`; every pilot config's cap moves.
