---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - research/configs/openrouter-endpoints/2026-12-01/meta_muse-spark-1.3.json
supersedes: none
---

**What.** Muse Spark is `meta/muse-spark-1.3`, the highest numbered release with a seeded endpoint, pinned to Google Vertex's `google-vertex/global` by the seed-first rule.

**Why.** OpenRouter lists six Muse Spark ids. The contributor tiers are a cheaper tier, not the model the lead named, and Muse Spark Open is a separate open-weight coding model. Meta's own endpoint does not list `seed`, so the rule of 2026-11-26 takes the cheapest seeded endpoint, Vertex's, the only one.

**Result.** 1.25 and 4.25 dollars per million in and out, equal to pi-ai's catalogue (ratio 1.0 and 1.0). The catalogue maps thinking off to null, so pi-ai sends no `reasoning` and the provider's default effort applies.

**Consequence.** Its reasoning tokens are unbounded by the request; PC3 sizes them as h1-cost's high case. If 1.3 is withdrawn, the rule falls to no seeded release.
