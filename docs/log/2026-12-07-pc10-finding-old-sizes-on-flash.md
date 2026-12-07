---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: PC10
chapter: discussion
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/scripts/pilot_design.py
supersedes: none
---

**What.** At the pilot sizes of 2026-12-01 the five pilots would cost at most about 101.79 dollars on Flash, against 249.86 on V4 Pro at the prices of 2026-12-01.

**Why.** To show the lead what holding the old sizes would save, beside the rerun that grows them.

**Result.** By `pilot_design.py`'s own pricing (`Builder`, `build_specs`) over the committed sizes of 2026-12-01: H1 11.19, H4 3.97, H2 10.61, H3 1.38, H5 74.65, high. H5's size is its whole airline test split, so the rerun leaves it as it is.

**Consequence.** Recorded for the lead's choice; the design follows its registered size rule (`docs/log/2026-12-07-pc10-decision-pilots-resized-by-the-rule.md`).
