---
date: 2026-12-13
author: claude-orchestrator
type: measurement
card: PC13
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-arms-cost.json
  - research/configs/arms-cost.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/arms_cost.py --config research/configs/arms-cost.json --out research/results/h1-arms-cost.json"
supersedes: docs/log/2026-12-13-pc13-measurement-arms-cost-fix-pass.md
---

**What.** The recount rerun with each guard call's prompt built from the measured policy text (1,019 tokens, C3's prompt less C2's), a 150-token header and the measured item size (92.7 tokens) times the items it is given.

**Why.** The guards' calls had been priced as a bare classification, below the policy text alone.

**Result.** Guard models 3.89 to 20.07 billed dollars; the arms 10.34 to 74.72; with the design 17.41 to 144.93, a margin of 5.07, no cut applied. Caps in order: H1 21.30, H4 46.21, E1 70.11, E2 98.19, H2 104.96, E7 107.04, E3 127.11, E5 127.58, E6 127.71, H3 135.75, H5 144.93.

**Consequence.** The pre-registration, the evaluation plan, card PC19 and AGENTS.md cite these figures.
