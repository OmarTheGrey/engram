---
date: 2026-12-01
author: claude-agent
type: finding
card: PC2
chapter: limitations
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - research/configs/openrouter-endpoints/2026-12-01/nvidia_nemotron-3-ultra-550b-a55b_free.json
supersedes: none
---

**What.** OpenRouter's keyless listings carry no rate limit, so every roster entry records `rate_limit: null`.

**Why.** The card's goal names each entry's rate limit. The endpoint lists give uptime, latency and throughput, and the model list's `per_request_limits` is null for every model on the roster; free-model limits are set per account, not per endpoint, and are not in the listing.

**Result.** No rate limit was read or recorded; none is stated from memory.

**Consequence.** Card PC3 reads OpenRouter's account limits for the free models (with the operator's key, or its documentation) before sizing a pilot that calls F1 to F3; a free pilot may need pacing.
