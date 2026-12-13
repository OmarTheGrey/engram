---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC12
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints/2026-12-13/models.json
  - research/configs/openrouter-endpoints/2026-12-01/nvidia_nemotron-3.5-super-vl_free.json
  - research/configs/interim/free-endpoints.json
  - research/tests/test_interim_tier.py
supersedes: none
---

**What.** The model list of 2026-12-13 shows the four free ids priced 0 and listing `seed` and tools; only Super VL lists structured output, the Gemma models list `response_format`, Lightning neither. Card PC11's endpoint listings hold no free endpoint, but card PC2's of 2026-12-01 hold each free model's one free endpoint: `google-ai-studio` for both Gemma models, `nvidia/nvfp4` for Lightning, `nvidia` for Super VL, quantisation listed as unknown but for Lightning's nvfp4.

**Why.** The draft said all but Lightning list structured output, reading `response_format` as structured output, which the listing keeps apart; and it asked the builder to read the listing on the day.

**Result.** Recorded per model, checked by tests against both listings.

**Consequence.** The day's reading is `make interim`'s, before every run; Lightning's endpoint is a 4-bit build, named wherever its numbers appear.
