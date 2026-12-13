---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/results/h1-pilot-design.json
  - research/tests/test_pilot_design.py
supersedes: none
---

**What.** The first full research test run failed `test_the_committed_design_is_what_the_script_computes`: the free models' entries added to `research/configs/spend-ratios.json` changed its sha256, which card PC11's design file records among its inputs.

**Why.** `research/scripts/pilot_design.py` hashes every input it reads, the ratio record among them, so any byte added there moves `research/results/h1-pilot-design.json` and its MANIFEST row, which the card must not move. The added entry for Gemma 4 31B's free id also duplicated card PC2's record of the same id, which a JSON reader would silently have kept only once.

**Result.** The ratio record restored byte for byte; a free id with no entry is metered at a zero bound in code; the test passes.

**Consequence.** Any later card that records a free endpoint there reruns the design and writes its measurement entry.
