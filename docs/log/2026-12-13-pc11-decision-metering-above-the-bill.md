---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - packages/runner/src/spend-cap.ts
  - packages/runner/src/model/custom-models.json
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** No PC11 pin is metered below its bill: an endpoint listing no cache-read price is metered at its input price for cache reads, and one whose cache-write price is above its input price is metered at that for input.

**Why.** The review found Qwen3.5 9B's cache reads billed at 0 and Terra's `openai/flex` cache writes (0.625) above its input (0.5) with no ledger term.

**Result.** spend-ratios.json records `metered` and `metering` beside the listed price; Qwen3.5 9B's catalogue price is replaced (custom-models.json) so its cache reads are metered at 0.08; Terra's ratio is 0.625 for all three parts, since its catalogue has price tiers. `test_run_limits.py` checks every 2026-12-13 pin; `pc11-pilots.test.ts` now checks every cache-read price.

**Consequence.** B1's high estimate rises by 0.21 dollars.
