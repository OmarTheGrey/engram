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
supersedes: docs/log/2026-12-13-pc11-measurement-pilot-design.md
---

**What.** MANIFEST row `research/results/h1-pilot-design.json` rerun after card PC11's review: a cost estimate, no model called.

**Why.** H5's simulator follows the judge, Terra's input is metered at its cache-write price, a judge sensitivity is added and the slices run last.

**Result.** Total 7.07 to 70.20 billed dollars against 150, reserve 79.80. H1 3.02 to 21.30, cap 21.30; H4 2.12 to 24.91, cap 46.21; H2 0.69 to 6.78, cap 52.99; H3 0.38 to 8.04, cap 61.03; H5 0.85 to 9.18, cap 70.21. Sensitivities: M1 ignoring reasoning off 121.61, the judge ignoring it 124.14, the simulator reasoning 72.53. The MANIFEST commit is a branch commit; the follow-up names the squash commit after merge.

**Consequence.** `ENGRAM_SPEND_CAP_USD=70.21`.
