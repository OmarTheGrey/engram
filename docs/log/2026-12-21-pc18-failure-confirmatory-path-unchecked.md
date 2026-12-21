---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/scripts/h1_table.py
  - research/tests/test_analysis.py
supersedes: none
---

**What.** Probe P13b: with a milestone present, `research/configs/h1-table.json` ran unchecked, and deleting `"statistics"` from `research/configs/h1-table-thesis.json` sent it down the confirmatory path, which wrote an H1 decision block with no freeze key.

**Why.** Only the thesis branch of `h1_table.py` consulted the freeze; the confirmatory branch, kept byte for byte for the registered configs, never asked whether a freeze was recorded.

**Result.** Once a freeze is recorded (the milestone exists, existed in the history, or its tag is there; `freeze_recorded`), a config the freeze covers is refused without `"statistics": "thesis"`, and a confirmatory table that would carry a decision is refused. A confirmatory table deciding nothing (the gate-by-action reading) still builds. Before a freeze the confirmatory path is unchanged. Three tests, failing on the old code.

**Consequence.** After the tag, only the thesis path, held to the milestone, writes an H1 decision.
