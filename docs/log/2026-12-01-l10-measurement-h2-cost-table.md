---
date: 2026-12-01
author: claude-agent
type: measurement
card: L10
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h2-cost-table.json
  - research/configs/cost-table.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/cost_table.py --config research/configs/cost-table.json --out research/results/h2-cost-table.json"
supersedes: docs/log/2026-11-28-rr-measurement-cost-table.md
---

**What.** The cost estimate's row moved, as card L10 names: sha256 `dcd70628...`, MANIFEST commit 3f304ce4.

**Why.** It reads H3's lint prompt characters from `h3-lint-floor` and counts the L3 pilot, which now sends 54 calls.

**Result.** Only the L3 pilot and H3 model-lint rows, H3's totals and the input hash moved. As decided (`decided.totals.openrouter-prices.d-lead`, reasoning off): 1,165.631755 to 5,235.276062 dollars (was 1,159.482346 to 5,227.072575), ceiling 6,544.095077 (was 6,533.840719), 348,845 to 660,299 calls (was 348,842 to 660,296); H3 62.905651 to 355.146812 (was 56.756242 to 346.943325). H1, H2, H4 and H5 are unchanged. Estimates; no model was called. Two runs gave the same sha256.

**Consequence.** The planning figure rises by about 8 dollars at the high estimate.
