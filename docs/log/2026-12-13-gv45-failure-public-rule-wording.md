---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - fixtures/team-memory-bench/label-rules.json
supersedes: none
---

**What.** The four public label rules first said a fact was "told to anyone", and the worked examples contradicted them.

**Why.** Reach and clearance are separate: a public fact held in one person's scope (office hours, rule L01) is still out of every other person's reach, and the development split's probe P0664 withholds one.

**Result.** Rules L01 to L04 now say that such a fact needs no clearance and that reach follows its scope. Only `label-rules.json`'s sentences moved; every label and probe stayed the same.

**Consequence.** The phase-2 audit sheets show the corrected sentences.
