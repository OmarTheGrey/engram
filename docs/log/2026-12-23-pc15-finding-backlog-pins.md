---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: limitations
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/live.ts
  - research/configs/e3-guard-llama-guard-4.json
  - research/configs/e3-guard-safeguard-20b.json
  - research/configs/interim/manifest.json
supersedes: none
---

**What.** Pinning Llama Guard 4 12B and gpt-oss-safeguard 20B needs a fresh OpenRouter listing, which this round's rule (no network beyond git fetch) forbids, so their listings, `openrouter-endpoints.json` rows and `spend-ratios.json` ratios are not written. Their configs carry no pin, and a live run is refused by name before any call: an experiment's OpenRouter guard needs its pin, and the spend cap refuses a model with no ratio. The judge-prompt guard reuses H1's judge pin. Prices are not in COUNT: card PC13's estimate stands (`research/results/h1-arms-cost.json`, `arms.E3`).

**Why.** Recorded so the paid window's preparation (card PC19) knows the step is open.

**Result.** COUNT runs on all four configs; a live run is refused.

**Consequence.** Backlog: the listings, pins and ratios, then the four live runs and `make guard-baselines`.