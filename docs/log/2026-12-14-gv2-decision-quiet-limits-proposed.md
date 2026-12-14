---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - packages/core/bench/guard.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: docs/log/2026-12-14-gv2-decision-quiet-from-process-times.md
---

**What.** The quiet limits, 1 core on average and 2.5 in the worst second, are proposed. The measured run's first step is a one-minute idle calibration of others' load, recorded as the table's calibration (`make perf-budget CALIBRATE=1` alone), and a decision entry confirms or revises the limits from it before any cell is judged. Others' load is read from the process list itself, no process set aside by name.

**Why.** The superseded entry said the burner tests held both limits; as written they compared windows and failed here. The limits were never checked against an idle machine: this one read 4.7 to 16.6 cores with servicing and other agents. The burner tests now assert each burner's own time: the outside one counted in others' load at 0.86 cores, the harness's own in its figure at 0.85. The coordinator's decision of 2026-12-14.

**Result.** In the workload file and the card.

**Consequence.** The calibration decides the limits.
