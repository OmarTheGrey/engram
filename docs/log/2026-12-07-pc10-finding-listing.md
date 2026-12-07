---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: PC10
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints/2026-12-07/deepseek_deepseek-v4-flash-0731.json
  - research/configs/openrouter-endpoints/2026-12-07/z-ai_glm-5.3.json
  - research/configs/openrouter-endpoints.json
supersedes: none
---

**What.** OpenRouter's keyless listing read on 2026-12-07 confirms the brief's facts, with two details it did not give.

**Why.** Card PC10 pins both models from it.

**Result.** Flash (sha256 `74c64018...`): no DeepSeek endpoint; cheapest seeded endpoints at the price weights are Wafer's `wafer/us` (nvfp4, 0.0458, 0.27), excluded, DeepInfra's `deepinfra/fp8/flex` (0.048, 0.144), not standard, then `deepinfra/fp8` (fp8, 0.06, 0.18, cache read 0.015; every sent parameter; max completion 384,000). GLM-5.3 (`39c9557a...`): Relace's `relace/fp4` (0.0698, 1.32) is cheapest at the weights, about 54.61 against `wafer/us`'s 54.72, but lacks `structured_outputs`, which the lint call sends; so `wafer/us` (fp4, 0.0697, 1.40, cache read 0.0689). Wafer's `wafer/us` for Flash is now cheaper than DeepInfra's.

**Consequence.** Both pins hold on this listing; the price check rereads it before each live run.
