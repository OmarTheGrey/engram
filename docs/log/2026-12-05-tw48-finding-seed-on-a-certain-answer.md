---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/model/scripts/local-model.ts
  - "ENGRAM_LOCAL_BACKEND=vulkan make local-model-speed"
supersedes: none
---

**What.** The speed files showed seed 2 giving the same text as seed 1 on CPU and Vulkan.

**Why.** Found by the review, which asked whether the seed reaches the sampler.

**Result.** It does: node-llama-cpp 3.22.3 passes `seed` into every sampler it makes (`_resolveSamplerConfig`). The fixed question's answer is near certain token by token: with top-p 0.8, a token above 0.8 probability is the whole nucleus, so every seed draws it. An open question differs by seed: `make local-model-speed` now also asks one at seeds 1 and 2, and on Vulkan reports `other_seed_other_text_on_an_open_question: true` beside `false` for the fixed question.

**Consequence.** The speed file says which question each seed check used.
