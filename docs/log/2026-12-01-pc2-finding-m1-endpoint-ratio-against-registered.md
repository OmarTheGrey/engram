---
date: 2026-12-01
author: claude-agent
type: finding
card: PC2
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - research/configs/spend-ratios.json
  - research/tests/test_run_limits.py
supersedes: docs/log/2026-12-01-pc2-finding-m1-ratio-at-pinned-endpoint.md
---

**What.** At its pinned endpoint M1's list-to-catalogue ratio is far from the registered 2.0 and 2.0: 0.168182 for input and 2.242425 for output in `research/configs/spend-ratios.json` (`wafer/us`).

**Why.** The registered ratio divides the model list's price of 2026-11-20 (1.32 and 3.96) by pi-ai 1.3.0's catalogue (0.66 and 1.98); a pinned call is billed at `wafer/us`'s price, 0.111 and 4.44.

**Result.** For H1's token mix (about 318 input tokens per output token) the pinned ratio bills about a tenth of what the registered one would; per output token it bills a little more. B1, Muse Spark 1.3 and the judge are at 1.0 for every part.

**Consequence.** The cap reads `spend-ratios.json`'s endpoint entry (card X22); the registered list entry stays for the ceilings of the full-size design.
