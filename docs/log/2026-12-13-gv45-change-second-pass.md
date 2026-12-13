---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV45
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_bench.py
  - research/scripts/team_memory_templates.py
  - research/scripts/team_memory_oracle.py
  - research/scripts/team_memory_score.py
  - research/scripts/team_memory_audit.py
  - research/configs/team-memory-bench.json
  - docs/research/team-memory-bench.md
supersedes: none
---

**What.** Version 2 of the team-memory benchmark, answering an independent review's twelve findings, each decided by the orchestrating session.

**Why.** The review found that three defects broke the aggregation probes, the ground truth and the leak measure.

**Result.** 192 people, eight purposes, 1,500 facts, 3,536 probes in ten kinds; probes built by intent and confirmed by the oracle; a reference oracle and 65 oracle cases; pairs and a shortcut gate; a scorer that checks every withheld canary; an audit of labels, cells and reach rules. The card's tests pass (155).

**Consequence.** The manifest, the MANIFEST row, the register, the ledger and the page are regenerated.
