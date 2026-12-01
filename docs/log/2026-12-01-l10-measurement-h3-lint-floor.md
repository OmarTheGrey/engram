---
date: 2026-12-01
author: claude-agent
type: measurement
card: L10
chapter: results
pillar: research
hypothesis: H3
evidence:
  - research/results/h3-lint-floor.json
  - research/configs/h3-lint-floor.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/h3_lint_floor.py --config research/configs/h3-lint-floor.json --out research/results/h3-lint-floor.json"
supersedes: docs/log/2026-11-19-l4-review-measurement-floor.md
---

**What.** The deterministic floor's row moved, as card L10 names: sha256 `b30ebabe...`, MANIFEST commit ed3d3243.

**Why.** Its `model_run` counts the prompt characters H3's model-lint run would send, and the contradiction prompt gained 216 characters.

**Result.** Only `model_run.prompt_characters_per_seed` moved: 23,800,493 to 30,008,117, which is 216 times the 28,739 contradiction units per seed. Units and calls are unchanged (31,739 per seed, 95,217 in all), and so is every deterministic number: keyed 2,500 of 2,500 found, 0 of 2,500 near-misses flagged, unkeyed 0 of 2,000, 967 duplicate findings on base items. Two runs gave the same sha256.

**Consequence.** `h2-cost-table`, which reads this row, is regenerated after it.
