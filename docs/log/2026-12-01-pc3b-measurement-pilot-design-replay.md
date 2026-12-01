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
supersedes: docs/log/2026-12-01-l10-measurement-h1-pilot-design.md
---

**What.** The pilot design row with H5's replay at seeds 1 to 3, MANIFEST row `research/results/h1-pilot-design.json`: a cost estimate with no model called.

**Why.** The lead's answer "Replay at 3 seeds, fund from H1", under the existing rebalancing rule.

**Result.** Total 15.59 to 228.85 high. H1 at its minimum, one seed: 58 GateMem items (39 violation), all 38 MEM-INV-Bench cases, 16.20. H4 one seed, 39 items, 3.97. H2 176 questions at seeds 1 to 3, 44.19. H3 39 states, 31.82. H5 20 tasks, 132.67. Caps: 16.20, 20.17, 64.36, 96.18, 228.86. 21.03 of H4's share stays unspent, since H4 draws inside H1's items at H1's seeds. COUNT=1: H1 384 sessions, H2 1,584, H3 2,476 calls, H4 117.

**Consequence.** A money question for the lead (`docs/log/2026-12-01-pc3b-finding-h1-at-its-minimum.md`).
