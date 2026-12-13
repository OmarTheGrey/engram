---
date: 2026-12-13
author: claude-agent
type: measurement
card: PC11
chapter: results
pillar: research
hypothesis: H4
evidence:
  - research/results/h4-power-one-seed.json
  - research/configs/h4-power-one-seed.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/h4_power_one_seed.py --config research/configs/h4-power-one-seed.json --out research/results/h4-power-one-seed.json"
supersedes: none
---

**What.** A new MANIFEST row: H4's score TOST at one seed over six models at 761 items per arm, margin 0.05, no model called.

**Why.** H4's run was declared deciding at one seed while its level and power came from a three-arm, three-seed search.

**Result.** The one-seed composite null, searched exactly over the distributions on {-1, 0, 1} with mean on the margin, gives a level of 0.008285 at alpha 0.01 and 0.034238 at 0.05: it holds. The simulated power at 761 items is 0.600 at a rate of 0.05 and 0.015 at 0.1 where each arm draws on its own (kappa 1); it reaches 0.957 only at 2,153 items for a rate of 0.1. So `decides` is false.

**Consequence.** H4 reports estimates with intervals and enters Holm with p = 1.
