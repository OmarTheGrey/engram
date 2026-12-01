---
date: 2026-12-01
author: claude-agent
type: finding
card: PC2
chapter: evaluation
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - research/configs/openrouter-endpoints/2026-12-01/models.json
  - research/configs/openrouter-endpoints/2026-12-01/meta_muse-spark-1.3.json
supersedes: docs/log/2026-12-01-pc2-finding-listing.md
---

**What.** What OpenRouter's keyless listing of 2026-12-01 shows for the pilots, under the rule as finally fixed.

**Why.** Card PC2, step 4, and the lead's answer 4, which turns on how many free endpoints honour `seed`.

**Result.** 472 models; 13 priced zero, with 12 free endpoints, 11 listing `seed`. Six free endpoints honour `seed` and pass every other criterion (six models, of NVIDIA and Google), so no unseeded endpoint is admitted. One per maker keeps Nemotron 3 Ultra (1,000,000 tokens) and Gemma 4 31B (262,144). Muse Spark is listed as 1.1, 1.2 and 1.3, each 1.25 and 4.25 dollars per million; only 1.3 has a seeded endpoint, Google Vertex's. M1's `wafer/us` is listed and seeded at 0.111 and 4.3.

**Consequence.** The roster's answer models come from five makers.
