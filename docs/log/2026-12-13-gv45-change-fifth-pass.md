---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV45
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - research/scripts/team_memory_oracle.py
  - research/scripts/team_memory_audit.py
  - research/configs/team-memory-bench.json
  - docs/research/team-memory-bench.md
supersedes: none
---

**What.** Version 5: clearance by category in the config, both oracles and the audit's policy sheet (one row per category a cell names); revoked recipients cleared for the category; askers capped and reported; every grant usable; the datasheet's tables generated.

**Why.** The fourth review's blocker and four things fixed with it, tests written first and committed failing.

**Result.** What else moved to keep every bar: copies of a person's fact go to the organisation's scope when no one in the person's team may be told it (copied fell to 113 otherwise); the per-kind above-clearance cap drops from 76 to 40; facts that exist and do not share a template order; the balancing score counts kind with team twice (it read 0.652). All 22 checks and 200 card tests pass.

**Consequence.** Documents regenerated.
