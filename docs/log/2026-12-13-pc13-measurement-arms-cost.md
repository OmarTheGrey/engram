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
supersedes: none
---

**What.** A new MANIFEST row: the registered experiments' cost, recounted beside card PC11's design, which it reads and does not move; no model called.

**Why.** The evaluation plan priced each arm "about" a figure, to be recounted by a script when the arms are registered.

**Result.** In billed dollars, low to high: instruction on every H4 model 1.16 to 14.30; the demonstration 3.57 to 28.07; guard models 2.89 to 25.21; the deadline curve's model arm 0.06 to 0.47; the labeller 0.04 to 0.13; the judge check 0.10 to 2.08; the model-free arms nothing. The arms total 7.82 to 70.26, and 14.88 to 140.47 with the design (`total`), 9.53 under the ceiling of 150, so no cut applies. The caps in the registered run order end at 140.47 (`caps_in_run_order`); the arms' interim runs send at most 3,839 requests.

**Consequence.** The pre-registration cites these figures; card PC19 recaps the paid configs.
