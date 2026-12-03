---
date: 2026-12-03
author: claude-agent
type: measurement
card: LD3
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-crosswalk.json
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/compliance/README.md
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --table docs/compliance/README.md"
supersedes: docs/log/2026-11-28-e9-16-measurement-crosswalk-review.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun alone after claim C50's gap was restated, decision 6 of card LD3 (the orchestrating session, under the lead's instruction of 2026-12-03).

**Why.** C50's gap said the two weeks waited for the lead's go and that no card covered the Knowledge profile's dogfood; on 2026-12-03 E9.5's go was given (decision 7) and card E9.17's Knowledge dogfood kit merged (#223).

**Result.** A support artefact, not a hypothesis result. The committed file reproduced its old cell `cb41e492...` before the edit; after it, and again after merging #223, the final run gives `ecd7f3df...`, the only change C50's gap line. `summary`: 53 claims, 50 evidenced by 118 tests in 37 files, not evidenced C30, C50 and C51, 34 obligations, all as before.

**Consequence.** C50 stays not evidenced until the members' reports are committed.
