---
date: 2026-12-01
author: claude-agent
type: finding
card: L10
chapter: evaluation
pillar: research
hypothesis: H3
evidence:
  - research/results/h3-lint-floor.json
  - research/configs/h3-lint-model.json
  - "make run CONFIG=research/configs/h3-lint-model.json COUNT=1"
supersedes: docs/log/2026-11-19-l4-review-finding-live-count.md
---

**What.** The live model-lint run on the full set makes 95,217 calls, 31,739 per seed at seeds 1 to 3, 30,008,117 prompt characters per seed (`model_run`), after card L10's prompt change.

**Why.** The contradiction prompt gained 216 characters, sent with each of the 28,739 contradiction calls per seed; review finding L10-2 asked for the count to be restated.

**Result.** The calls are unchanged; the prompt characters rose from 23,800,493 by 6,207,624. As before, 26,739 of the 28,739 contradiction calls per seed concern no label, since L3 pairs each item with five neighbours. The reviewer's table of the earlier entry (half-widths of a per-subtype recall by questions run) depends on calls, not characters, and stands: 100 questions, about 19,000 calls, 0.098 at p 0.5; 500, 95,217, 0.044.

**Consequence.** The run's size is the lead's; its cost is in `research/results/h2-cost-table.json`.
