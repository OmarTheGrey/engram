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
supersedes: none
---

**What.** What OpenRouter's keyless listing of 2026-12-01 shows (the roster's `summary`).

**Why.** Card PC2, step 4, and the lead's answer 4 of 2026-12-01, which turns on the count of seeded free endpoints.

**Result.** 472 models; 13 priced zero, with 12 free endpoints, 11 of which list `seed`. Six free models pass the rule with a seeded endpoint (four are outside pi-ai 1.3.0's catalogue, two Lyria models return audio, one id is a router), so no unseeded endpoint is admitted. Kept, by context: NVIDIA's Nemotron 3 Ultra, 3.5 Lightning (nvfp4) and 3.5 Super VL, all 1,000,000 tokens. Muse Spark is listed: 1.1, 1.2 and 1.3, each 1.25 and 4.25 dollars per million in and out; only 1.3 has a seeded endpoint, Google Vertex's, not Meta's own. M1's `wafer/us` is still listed and seeded, now 0.111 and 4.3.

**Consequence.** Every free model is NVIDIA's: H4's pilot spans three makers at most.
