---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-roster.json
  - packages/runner/src/model/custom-models.json
  - research/scripts/pilot_design.py
supersedes: none
---

**What.** DeepSeek V4.1 Flash judges at reasoning effort none and temperature 0, with the registered token limits and prompts.

**Why.** GPT-6.1 Terra was sent no temperature only because none of its endpoints listed it; Cohere's `cohere/fp8` lists temperature, so the registered judges' 0 is sent. Effort none keeps the judge as the registered GPT-4o judges ran, without reasoning, and LongMemEval's judge answers in 10 tokens, which reasoning would consume.

**Result.** The custom entry maps off to none (its supported efforts are max, high, low and none); the roster refuses to pin the judge otherwise. `judge_block` in `research/scripts/pilot_design.py` writes temperature from the base config when the pinned endpoint lists it.

**Consequence.** H1's preconditions add a check, on the smoke run's ledger, that the judge honours effort none.
