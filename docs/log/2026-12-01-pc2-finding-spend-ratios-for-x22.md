---
date: 2026-12-01
author: claude-agent
type: finding
card: PC2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-roster.json
  - packages/runner/src/model/custom-models.json
supersedes: none
---

**What.** The entries the pilot models need in card X22's `research/configs/spend-ratios.json`, which X22 is being changed to key by model and endpoint, with input, output and cache-read ratios, reading `custom-models.json` too. PC2 adds them after X22 merges.

**Why.** The coordinator asked for them; the roster's ratios are per pinned endpoint, read 2026-12-01.

**Result.** Ratios in, out, cache read. M1 at `wafer/us`: 0.168182, 2.171717, 4.409091 (the pilots' figure; the registered 2.0 and 2.0 stays the design's). Judge Terra at `openai`: 1, 1, 1 against `custom-models.json`. B1 GPT-5.4 at `openai`: 1, 1, 1. Muse Spark 1.3 at `google-vertex/global`: 1, 1, 1. F1 Nemotron 3 Ultra at `nvidia` and F2 Gemma 4 31B at `google-ai-studio`: free, ratio 0.

**Consequence.** After merging main once X22 is in, PC2 copies these rows from the roster.
