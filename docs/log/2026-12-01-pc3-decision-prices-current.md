---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/results/h1-pilot-design.json
supersedes: docs/log/2026-12-01-pc3-decision-billed-prices.md
---

**What.** The prices as they now stand: every model at its pinned endpoint in `research/configs/spend-ratios.json`, H5's simulator included, which is `openai/gpt-6.1-terra` at `openai` (1 and 5 dollars per million), priced without reasoning; no model is priced at a list price.

**Why.** The earlier entry named gpt-4.1 at its list price; the lead replaced it (review finding PC3-S4).

**Result.** M1 at 0.111 and 4.44, terra at 1 and 5 for the judges and the simulator, Muse Spark at 1.25 and 4.25, the free models at 0; the smoke run and B1 still at their registered GPT-4o judge.

**Consequence.** None.
