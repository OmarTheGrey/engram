---
date: 2026-12-07
author: claude-orchestrator
type: measurement
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/configs/pilot-design.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/pilot_design.py --config research/configs/pilot-design.json --out research/results/h1-pilot-design.json --write-configs"
supersedes: docs/log/2026-12-07-pc10-measurement-pilot-design.md
---

**What.** MANIFEST row `research/results/h1-pilot-design.json` rerun after card PC10's review fix pass: a cost estimate, no model called.

**Why.** The design records the sha256 of its inputs, and two moved: the roster (GLM-5.3's ratios rounded up) and the spend ratios (`pricing_other` recorded). No figure the design computes reads either change.

**Result.** Only the two input hashes in the file differ; every size, cost, cap, move and sensitivity is the superseded entry's: total 34.05 to 226.53 high; H1 96.29, H4 3.97, H2 26.65, H3 24.96, H5 74.65; caps 96.30, 100.27, 126.93, 151.89, 226.54. `--write-configs` rewrote the pilot configs byte for byte. The new sha256 is in the MANIFEST row; a second run gives the same bytes.

**Consequence.** None for the pilots; the lead's "Larger pilots" stands.
