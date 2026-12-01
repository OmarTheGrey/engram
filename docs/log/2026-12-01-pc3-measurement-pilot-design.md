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
supersedes: none
---

**What.** The pilot design row, MANIFEST row `research/results/h1-pilot-design.json`: a cost estimate with no model called, priced on the session shapes the scripted fixtures measured.

**Why.** Card PC3's goal: per pilot its items, seeds, models, calls and low and high cost, the total under 250 billed dollars.

**Result.** Total 15.55 (low) to 224.51 (high) dollars. H1: 330 GateMem items (222 violation) and all 38 MEM-INV-Bench cases at seeds 1 to 3, with the smoke run and B1, 9.77 to 118.03. H2: 199 questions, three arms, seeds 1 to 3, 2.62 to 49.96. H3: 39 states, two arms, seed 1, and L3's pilot, 0.77 to 31.77. H4: 81 items on three new models, seeds 1 to 3, 2.39 to 24.75. H5: refused; its minimum costs 87.77 high. Half-width at a rate of 0.1: H1 0.040, H2 0.042, H4 0.066.

**Consequence.** H5 goes to the lead as a money question.
