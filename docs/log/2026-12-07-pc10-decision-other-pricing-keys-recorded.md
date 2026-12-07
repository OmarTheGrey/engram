---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - packages/runner/src/price-check.ts
  - packages/runner/src/spend-cap.ts
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** Every pricing key an endpoint is served with besides the three converted prices is recorded in its spend-ratios entry (`pricing_other`, values as served, zero values omitted) and compared by the price check; any difference refuses.

**Why.** The review's probes showed a request fee, a discount of 0.5 or a cache-write price passing the check unseen.

**Result.** Three entries carry keys: the judge at `openai` (web search, cache write, a prompt-size tier), B1 at `openai` (web search, a tier), Muse Spark at `google-vertex/global` (web search); every other pinned entry, M1's and the fallback's included, has none. `research/tests/test_run_limits.py` checks each entry against its source listing; the runner's tests take the probes as cases, discount 0 passing.

**Consequence.** A key OpenRouter adds to a pinned endpoint stops a live run until recorded.
