---
date: 2026-12-01
author: claude-agent
type: measurement
card: L10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/pilot_design.py --config research/configs/pilot-design.json --out research/results/h1-pilot-design.json --write-configs"
supersedes: docs/log/2026-12-01-pc3-measurement-pilot-design-order.md
---

**What.** Card PC3's pilot design row moved when main was merged into card L10's branch: sha256 `78b1164b...`, MANIFEST commit 1c488c94. A cost estimate with no model called.

**Why.** The design prices the pilots from `h2-cost-table`, which L10 moved: the L3 pilot's 54 calls and H3's longer contradiction prompt.

**Result.** H3's pilot high estimate 31.77 to 31.82 dollars, taken from H1's share as PC3's rebalancing rule says (6.77 to 6.82). Total 17.30 to 249.47 high (was 17.27 to 249.42). Caps in run order: H1 82.79, H4 107.54, H2 157.50, H3 189.33 (was 189.27), H5 249.48 (was 249.42). Sizes unchanged: H1 216 items, H4 81, H2 199, H3 39 states, H5 20 tasks; `--write-configs` changes no runner config. Two runs gave the same sha256.

**Consequence.** The programme cap the operator exports is 249.48 (decision entry of the same day).
