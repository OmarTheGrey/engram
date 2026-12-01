---
date: 2026-12-01
author: claude-agent
type: finding
card: PC2
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - research/configs/pilot-roster.json
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** At its pinned endpoint M1's list-to-catalogue ratio is 0.168182 for input and 2.171717 for output, not the 2.0 and 2.0 registered in `RATIOS` (`research/tests/test_run_limits.py`).

**Why.** Card X22 converts ledger dollars to billed dollars by this ratio. The registered ratio divides the model list's price of 2026-11-20 (1.32 and 3.96) by pi-ai 1.3.0's catalogue (0.66 and 1.98); a pinned call is billed at `wafer/us`'s price, 0.111 and 4.3 today.

**Result.** For H1's token mix (about 318 input tokens per output token) the pinned ratio bills less than the registered one, but per output token it bills more. B1's ratio is 1.0 and 1.0; Muse Spark 1.3's is 1.0 and 1.0.

**Consequence.** X22 should read the roster's per-entry ratio, not `RATIOS`, for the pilots; nothing registered changes here.
