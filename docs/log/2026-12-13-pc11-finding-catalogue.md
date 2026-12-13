---
date: 2026-12-13
author: claude-agent
type: finding
card: PC11
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/model/custom-models.json
  - research/configs/pilot-roster.json
supersedes: none
---

**What.** How pi-ai 1.3.0's catalogue meets the new roster.

**Why.** The runner reaches a model only through it, and the cap meters its prices.

**Result.** It lacks Qwen4-35B-A3B and the dated DeepSeek V4.1 Flash 1017 (only the undated alias), so both are custom entries at their pinned price, templates Qwen3.6 35B A3B and the alias. It cannot turn reasoning off for Muse Glimmer 30B or LFM2.5-24B-A2B (`thinkingLevelMap.off` is null; the model list marks both mandatory), so each runs at its provider's default effort, its reasoning inside its output tokens. It prices Gemma 4 31B with no cache read. Qwen3.5 9B's pinned flex tier lists no cache-read price.

**Consequence.** Every report on Muse Glimmer or LFM2.5 says so.
