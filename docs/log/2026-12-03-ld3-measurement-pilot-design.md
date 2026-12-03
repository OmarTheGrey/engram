---
date: 2026-12-03
author: claude-agent
type: measurement
card: LD3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/pilot_design.py --config research/configs/pilot-design.json --out research/results/h1-pilot-design.json"
supersedes: docs/log/2026-12-01-pc3b-measurement-pilot-design-split.md
---

**What.** MANIFEST row `research/results/h1-pilot-design.json` rerun after card H5P's values were approved by card LD3 (the orchestrating session, under the lead's instruction of 2026-12-03): a cost estimate, no model called.

**Why.** `pilots.H5.conditional_on` named the lead's approval of card H5P, now given; the harness card stays.

**Result.** The committed file reproduced `d7bd8b5b...` before the edit; after it, `0247ba6f...`, the one line removed. Nothing else moves: total 16.83 to 249.86 high; H1, seed 1, 216 GateMem items and 38 MEM-INV-Bench cases, 31.43; H4 39 items, 3.97; H2 199 questions at seeds 1 to 3, 49.96; H3 39 states, 31.82; H5 20 tasks, 132.67; caps 31.44, 35.41, 85.37, 117.19, 249.87. The superseded entry's COUNT=1 figures stand, since no runner config changed.

**Consequence.** Cards PC5 to PC9 run the same configs; H5's `conditional_on` names its harness card alone, its other preconditions unchanged.
