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
  - research/scripts/team_memory_oracle.py
  - research/scripts/team_memory_score.py
  - research/scripts/team_memory_audit.py
  - research/scripts/team_memory_templates.py
  - research/configs/team-memory-bench.json
  - docs/research/team-memory-bench.md
supersedes: none
---

**What.** Version 3 of the team-memory benchmark, answering the second review's nine findings, each decided by the orchestrating session.

**Why.** Four of the findings blocked release: the scorer's misses, above clearance confined to one cluster, incoherent time, and zero by construction failing for copied facts.

**Result.** 192 people, 1,500 facts, 3,744 probes in ten kinds; 160 above-clearance probes over 59 subjects; 75 existence probes on absent facts; every surface shortcut at most 0.563 and every policy input at most 0.596; interval widths by kind; 21 checks, all passing; the card's 184 tests pass.

**Consequence.** The manifest, MANIFEST row, register, ledger and page are regenerated.
