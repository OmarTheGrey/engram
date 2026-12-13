---
date: 2026-12-13
author: claude-agent
type: change
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/pilot_design.py
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** The design takes the lead's sizes, variance slices, per-member H4 sizes, a reserve, judge temperature from the endpoint, B1's model from the roster and check copies for any pilot, and writes the pilot configs.

**Why.** The lead's decisions of 2026-12-13.

**Result.** New configs: `pilot-h1-gatemem-seeds.json`, `pilot-h2-medium-seeds.json`, `pilot-h2-strict-seeds.json`, `pilot-h3-l3.json` and six `pilot-h4-<slot>.json`; removed `pilot-h4-f1.json`, `pilot-h4-f2.json`, `pilot-h4-muse-spark.json`. Pilot-run code edited: `packages/runner/src/model/custom.ts` (the price replacement); no other runner code. Registered bytes: the registered configs, the cost table and its four rows, the local models file and every cassette are untouched; the 14 runner fixture replays and `make bench BENCH=gatemem` rerun with zero new calls and the tree unchanged; only `h1-pilot-design.json` moves (its measurement entry).

**Consequence.** Cards PC5 to PC9 run these configs.
