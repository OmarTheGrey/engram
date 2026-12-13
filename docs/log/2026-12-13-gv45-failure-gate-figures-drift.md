---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - docs/research/team-memory-bench.md
supersedes: none
---

**What.** The datasheet's policy maximum was a little low: the reviewer measured fact kind with asker team at 0.631 and kind with team and relation at 0.625 against the figures typed into the datasheet.

**Why.** The gate's figures, the cluster table and the clearance table were copied into the datasheet by hand.

**Result.** `datasheet_blocks` prints five tables from the build (categories, clearance cells, probes by kind, both cluster units, the gate) between markers, `make team-memory-bench` rewrites them, and a test fails when the datasheet differs from the build.

**Consequence.** The figures cannot drift from the data.
