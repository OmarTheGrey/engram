---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - packages/runner/test/rv6-endpoints.test.ts
supersedes: none
---

**What.** Every pilot slot is pinned by `cheapest-8bit`: among seeded endpoints holding every sent parameter on a standard or flex tier with one fixed price, those at fp8, int8, fp16, bf16 or fp32 where any exists, else all; the maker's own first, else the cheapest at the price weights.

**Why.** The lead's 8-bit rule and "flex tier where possible and unproblematic". The orchestrating session's choices: a quantisation listed as unknown is not 8 bits or better; int8 and fp32 count; a prompt-size tier above 65,926 tokens, the bound of a pilot session's prompt, keeps a price fixed.

**Result.** Alibaba's own Qwen4 endpoint, unknown, at M1's price, does not qualify; PrimeIntellect's fp8 flex tier wins. Rejected flex tiers: DeepInfra's Gemma fp8 (no tools), Qwen3.5 9B's PrimeIntellect (no seed), the judge's DeepInfra fp8 (dearer). No tie arose.

**Consequence.** `rv6-endpoints.test.ts` checks every pin by this rule.
