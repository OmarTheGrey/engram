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
supersedes: docs/log/2026-12-01-pc2-finding-spend-ratios-for-x22.md
---

**What.** The rows the pilot models need in card X22's `research/configs/spend-ratios.json`, which X22 keys by model and endpoint with input, output and cache-read ratios and which reads `custom-models.json` too. PC2 adds them after X22 merges.

**Why.** The coordinator asked for them; the roster's ratios are per pinned endpoint, read 2026-12-01.

**Result.** Ratios in, out, cache read. M1 at `wafer/us`: 0.168182, 2.171717, 4.409091. Judge Terra at `openai`: 1, 1, 1. B1 at `openai`: 1, 1, 1. Muse Spark 1.3 at `google-vertex/global`: 1, 1, 1. F1 at `nvidia` and F2 at `google-ai-studio` are free: in the roster `free: true` with `ratio: null`, which X22's rule writes as ratio 0, its bill being 0.

**Consequence.** The free rows are translated, not copied.
