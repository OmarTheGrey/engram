---
date: 2026-12-13
author: claude-orchestrator
type: measurement
card: PC13
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-interval-coverage.json
  - research/configs/interval-coverage.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/interval_coverage.py --config research/configs/interval-coverage.json --out research/results/h1-interval-coverage.json"
supersedes: none
---

**What.** A new MANIFEST row: the coverage of the registered intervals on 500 seeded beta-binomial trials a cell, over rates 0.005 to 0.3, within-cluster correlations 0.05 to 0.5 and three designs (91 clusters of 24, 60 of 10, 140 of 1 to 3), and paired rare events.

**Why.** The envelope undercovered for rare, clustered events in the reviewer's simulation.

**Result.** No threshold of 5 to 30 event clusters held 0.94 in every cell (`t_rate`, `t_paired`: `always_bound`). At rate 0.01 and correlation 0.5 the envelope covers 0.756, 0.722 and 0.998 on the three designs, the bound 0.972, 0.974 and 0.954; the bound's worst rate cell is 0.954, its worst difference cell 0.970. At GateMem's shape with events in 30 clusters the bound's width is 0.061, the envelope's 0.010.

**Consequence.** The registered interval is the bound always.
