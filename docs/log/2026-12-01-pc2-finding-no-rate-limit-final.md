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
  - research/configs/openrouter-endpoints/2026-12-01/google_gemma-4-31b-it_free.json
supersedes: docs/log/2026-12-01-pc2-finding-no-rate-limit-in-listing.md
---

**What.** OpenRouter's keyless listings carry no rate limit, so every roster entry records `rate_limit: null`.

**Why.** The card's goal names each entry's rate limit. The endpoint lists give uptime, latency and throughput only, and the model list's `per_request_limits` is null for every model on the roster; free-model limits are set per account, not per endpoint.

**Result.** No rate limit was read or recorded, and none is stated from memory.

**Consequence.** Card PC3 reads OpenRouter's account limits for the free models F1 and F2 (with the operator's key, or its documentation) before sizing a pilot that calls them; a free pilot may need pacing.
