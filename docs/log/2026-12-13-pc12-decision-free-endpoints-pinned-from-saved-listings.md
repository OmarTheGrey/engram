---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/interim/free-endpoints.json
  - research/configs/openrouter-endpoints/2026-12-01/google_gemma-4-31b-it_free.json
  - packages/runner/src/spend-cap.ts
  - packages/runner/src/price-check.ts
supersedes: none
---

**What.** The free endpoints are pinned from the listings card PC2 saved on 2026-12-01 and read again by `make interim` before every run; `research/configs/spend-ratios.json` gains no entry, and a `:free` id with no ratio entry is metered at a zero bound in code.

**Why.** This card makes no network call. Adding free entries to the ratio record moved its sha256, which `research/results/h1-pilot-design.json` records, so card PC11's design file would have moved; the first full test run caught it. OpenRouter serves a `:free` id from free endpoints only, so its bound is zero, and the free endpoints' record states each at price 0 from the listings.

**Result.** The ratio record and the design are byte for byte as merged. The interim configs carry pins.

**Consequence.** If a pinned free endpoint changes, the session records the new listing and reruns `make interim-configs`.
