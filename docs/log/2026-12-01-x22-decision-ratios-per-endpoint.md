---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/configs/openrouter-endpoints.json
  - packages/runner/src/spend-cap.ts
supersedes: docs/log/2026-12-01-x22-decision-split-and-ratio-file.md
---

**What.** `research/configs/spend-ratios.json` stays the one source, keyed by model and endpoint: per model its catalogue price (input, output, cache_read), per endpoint the listed price, its source and the ratio, each with input, output and cache_read (`RatiosFile` in spend-cap.ts; the file's `format` block). The endpoint is the run's routing: the one tag of a pin with no fallback, `*` otherwise on OpenRouter, `list` off it. Cache reads, the ledger cost beyond input and output, bill at their own ratio. Ratios are rounded up to six decimals.

**Why.** The orchestrator's decision on review finding X22-1: OpenRouter bills the pinned endpoint's price, and M1 at wafer/us is 0.168, 2.24 and 4.41 times the catalogue, not 2.0.

**Result.** M1 at wafer/us, the gpt-4o judges at openai; the registered list entries kept for the ceilings.

**Consequence.** A model unpinned or falling back needs a `*` bound, or refuses under a cap.
