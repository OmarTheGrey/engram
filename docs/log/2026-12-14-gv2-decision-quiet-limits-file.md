---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-quiet-limits.json
  - research/configs/perf-budget.json
  - research/scripts/perf_budget.py
supersedes: docs/log/2026-12-14-gv2-decision-quiet-limits-proposed.md
---

**What.** A guard table is judged under the limits in research/configs/guard-quiet-limits.json, which the config names by sha256 and the workload's hash does not cover. The workload keeps the proposed limits the harness waits under. To confirm, a decision entry copies the table's calibration into the file and sets each limit between the calibration's figure and the proposed limit; the script refuses anything else.

**Why.** Confirming must not force a new measurement, and nothing measured depends on the judging limits, since quiet is recomputed from recorded figures. A limit looser than the one registered before measuring could make a loaded run quiet after the fact, so it is refused: loosening is a new workload. The table states both sets of limits and the judging file's sha256. The superseded entry allowed revising either way.

**Result.** In the script, the configs and the card.

**Consequence.** No cell is met until the calibration confirms the limits.
