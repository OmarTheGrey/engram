---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV22
chapter: implementation
pillar: evaluation
hypothesis: none
evidence:
  - research/configs/guard-load.json
  - research/scripts/guard_load.py
  - research/tests/test_guard_load.py
supersedes: none
---

**What.** `research/results/gv-guard-load.json` is written only from the config's full run (100,000 items and reads, 40, 80 and 160 guards a second, 600 seconds each) made without `ALLOW_LOADED`, quiet at every rate, with no admission violation. A smoke run writes its table under `.engram/guard-load`, marked not a result. No MANIFEST row and no results register section are added before that run.

**Why.** The lead's words of 2026-12-21: "dont do any multihour test or runs and backlog them for now and focus on the raw coding work needed to make this perfect and perform as best as possible". Card GV23's surfaces result set the same pattern.

**Result.** The smoke run passed its check; the full run is Backlog.

**Consequence.** The run that lands the result adds the MANIFEST row, the register section and a measurement entry.
