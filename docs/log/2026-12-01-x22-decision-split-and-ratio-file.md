---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/configs/openrouter-prices.json
  - research/results/h2-cost-table.json
supersedes: none
---

**What.** The ratios live in their own file, `research/configs/spend-ratios.json` (catalogue price and ratio per model, null when none), not a block of `openrouter-prices.json`. A call's input and output parts are its tokens at the recorded catalogue price, each times its own ratio; what the ledger charged beyond them (cache reads) is billed at the higher ratio.

**Why.** The cost table copies `openrouter-prices.json`'s models into `research/results/h2-cost-table.json`, so a block there could move a MANIFEST row. The ledger (`UsageRecord`) holds a call's tokens and total cost, not its input and output cost apart, and changing it is another package's card.

**Result.** For M1 a million tokens each way bills 5.28 at list against 2.64 in the ledger (spend-cap.test.ts).

**Consequence.** A model priced differently in a later pi-ai would be billed at the recorded catalogue price until its entry is updated; test_run_limits.py pins pi-ai 1.3.0, so it fails first.
