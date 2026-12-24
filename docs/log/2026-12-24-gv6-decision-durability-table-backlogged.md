---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/durability.py
  - research/configs/durability.json
  - research/tests/test_durability.py
supersedes: none
---

**What.** The durability table's script, config and tests are built: the harness gains `--durability` (recorded in its header and backend info), and `research/scripts/durability.py` gives per mode the open-loop p50 and p99 and the record stage's, with bootstrap intervals over runs, `insufficient` under 10,000 guards or five runs, `not measured` without a samples file. The samples, `research/results/gv-durability.json` and its MANIFEST row are not made on this branch.

**Why.** The lead, 2026-12-21: "dont do any multihour test or runs and backlog them for now and focus on the raw coding work needed to make this perfect and perform as best as possible". The cells are wall-clock runs on a quiet machine under card GV2's protocol.

**Result.** The pytest runs the script on planted samples; no result file exists.

**Consequence.** Backlog: four harness runs, then the script, the MANIFEST row, the register and the results page.
