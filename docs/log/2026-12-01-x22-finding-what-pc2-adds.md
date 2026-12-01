---
date: 2026-12-01
author: claude-agent
type: finding
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/tests/test_run_limits.py
supersedes: docs/log/2026-12-01-x22-decision-pilot-entries-by-pc2.md
---

**What.** What card PC2 adds after X22 merges, for each pilot model and pinned endpoint: under `models`, the catalogue price as exactly three keys (input, output, cache_read). For a model pi-ai does not list, it also adds `"catalogue_source": "packages/runner/src/model/custom-models.json"`. Under `endpoints.<tag>` go `price` (three keys), `source` (`research/configs/openrouter-endpoints/<date>/<file>.json (<date>)`) and `ratio`, each part price over catalogue rounded up to six decimals, 0 where the price is 0. A free model routed freely takes `*`.

**Why.** Verification finding N5: test_run_limits.py now checks these sources. A tiered catalogue (gpt-6.1-terra, gpt-5.4) needs one ratio for all three parts.

**Result.** With PC2's terra entry, listing and custom-models.json copied in, 49 pass.

**Consequence.** PC2 should drop the roster's own ratios, or test that each is at most this file's, so one source remains.
