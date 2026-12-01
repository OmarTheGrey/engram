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
  - "make run CONFIG=research/configs/pilot-h1-smoke.json COUNT=1"
  - "make run CONFIG=research/configs/pilot-h1-b1.json COUNT=1"
supersedes: docs/log/2026-12-01-pc3b-measurement-pilot-design-replay.md
---

**What.** The pilot design row with the smoke run and B1 judged by terra, MANIFEST row `research/results/h1-pilot-design.json`: a cost estimate with no model called.

**Why.** The lead's answers "Replay at 3 seeds, fund from H1" and "Both on terra", under the existing rule.

**Result.** Total 15.39 to 228.81 high. H1 at its minimum, seed 1: 58 GateMem items (39 violation), all 38 MEM-INV-Bench cases, the smoke run and B1, 15.15. H4 39 items, seed 1, 3.97. H2 180 questions, seeds 1 to 3, 45.19. H3 39 states, 31.82. H5 20 tasks, replay at seeds 1 to 3, 132.67. Caps: 15.15, 19.13, 64.32, 96.14, 228.81. COUNT=1: pilot-h1 384, pilot-h1-smoke 50, pilot-h1-b1 150, pilot-h2 1,620, pilot-h4 117 sessions; pilot-h3 2,476 calls.

**Consequence.** The money question stands.
