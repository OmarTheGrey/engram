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

**What.** Card X22 keeps one ratio per model in `research/configs/spend-ratios.json`, against the model list price of 2026-11-20. The roster's ratios are per pinned endpoint, read 2026-12-01; the two files must be reconciled after X22 merges.

**Why.** The coordinator asked for the entries the pilot models need there.

**Result.** M1: catalogue 0.66 and 1.98, at `wafer/us` 0.111 and 4.3, ratio 0.1682 and 2.1717 (X22 has the registered 2.0 and 2.0). Judge Terra: catalogue 1 and 5 from `custom-models.json`, ratio 1 and 1 (X22 has null). B1 GPT-5.4, ratio 1 and 1. Muse Spark 1.3, 1.25 and 4.25 both ways, ratio 1 and 1. F1 and F2 free, ratio 0. B1, Muse Spark and the free models have no X22 entry.

**Consequence.** X22's check reads only pi-ai's catalogue; Terra's entry needs it to read `custom-models.json` too.
