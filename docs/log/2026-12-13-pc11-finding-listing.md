---
date: 2026-12-13
author: claude-agent
type: finding
card: PC11
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints/2026-12-13/models.json
  - research/configs/openrouter-endpoints/2026-12-13/qwen_qwen4-35b-a3b.json
  - research/configs/openrouter-endpoints/2026-12-13/deepseek_deepseek-v4.1-flash-1017.json
supersedes: none
---

**What.** OpenRouter's keyless listings of 2026-12-13 for the eleven models read, committed as served.

**Why.** Card PC11 pins from them.

**Result.** Qwen4-35B-A3B's cheapest fp8 endpoint is PrimeIntellect's flex tier (0.03, 0.18); its standard fp8 ones tie at 0.06 and 0.36, so the flex tier removed a tie. DeepSeek V4.1 Flash's own endpoint honours no seed; Cohere's fp8 (0.045, 0.27) is cheapest at 8 bits. Several endpoints list time-window prices (DeepSeek, Pareto, Alibaba) or a `discount` key (DeepInfra, StepFun), whose billing effect the listing does not state; none is pinned. Nemotron 3 Ultra's paid listing has only 4-bit seeded endpoints. Terra's `openai/flex` lists half the standard price.

**Consequence.** The price check rereads these before the first live call.
