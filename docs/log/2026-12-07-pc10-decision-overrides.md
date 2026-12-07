---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/price-check.ts
  - research/configs/spend-ratios.json
  - research/results/h1-check-runs-cost.json
supersedes: none
---

**What.** The listing's `overrides` are of two kinds, prompt-size tiers (`min_prompt_tokens`) and time windows (`utc_start`, `utc_end`, `utc_days`); the check's message had called both time-of-day prices. A recorded tier passes with a line naming its threshold; a time window, or an override of unknown kind, refuses.

**Why.** The cap converts every call at one price. Above a tier's threshold a call is billed more than it counts, and a time window changes the price by the hour.

**Result.** The judge's and B1's `openai` endpoints list a tier at 272,000 prompt tokens; B1's calls average about 5,700 input tokens at the high estimate (`research/results/h1-check-runs-cost.json`), so no pilot call is estimated near it. No pinned endpoint lists a time window; DeepSeek's and Alibaba's own endpoints do.

**Consequence.** Pinning an endpoint with a time window needs a cap that converts by the hour.
