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
  - research/configs/pilot-roster.json
  - research/results/h1-pilot-design.json
supersedes: none
---

**What.** Tokens are priced at each model's pinned endpoint in `research/configs/spend-ratios.json`; the smoke run and B1 as their registered configs name their models, GateMem's judge there being GPT-4o; judges and simulators reason not at all; gpt-4.1 at its list price.

**Why.** The spend-ratios file is what the cap counts (card X22), and M1's output there, 4.44, is above the roster's 4.3. The check configs are registered and do not move, so their own judge is their honest price. The cost table prices judges without reasoning, and the pilots' judge is sent effort none.

**Result.** M1 at 0.111 and 4.44 dollars per million, the judge at 1 and 5, Muse Spark at 1.25 and 4.25 with reasoning it cannot turn off (4,096 tokens a call, high).

**Consequence.** If the smoke run moves to the pilots' judge, it costs less than estimated.
