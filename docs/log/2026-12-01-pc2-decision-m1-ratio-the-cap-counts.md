---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/spend-ratios.json
  - research/configs/pilot-roster.json
  - research/tests/test_pilot_roster.py
supersedes: docs/log/2026-12-01-pc2-decision-m1-pilot-ratio.md
---

**What.** The pilots' spend cap counts M1 by `research/configs/spend-ratios.json` at `wafer/us`: 0.168182 for input, 2.242425 for output (4.44 dollars per million, the 2026-11-26 price, the higher of two listings), 4.409091 for cache reads. The registered 2.0 and 2.0 stays the full-size design's figure. The orchestrating session's decision, under the lead's delegation.

**Why.** The cap must count the bill charged at the pinned endpoint, never less. Verification finding N1: the earlier entry named the roster's 2.171717 as what the cap counts.

**Result.** The roster's 0.168182, 2.171717 and 4.409091 (the 2026-12-01 price of 4.3, rounded to nearest, where X22 rounds up) are informational; a test holds each at or below spend-ratios.json's.

**Consequence.** Only spend-ratios.json moves what the cap counts.
