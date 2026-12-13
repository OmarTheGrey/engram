---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GV45
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_audit.py
  - docs/research/team-memory-audit.md
supersedes: none
---

**What.** The benchmark's audit kit gave a blind reader no definition of the four levels, and the only document that states what a level is for, the datasheet, also holds the answers: the label rules and the clearance table.

**Why.** Found when the kit was first drawn. The label audit of GateMem had the same gap the same day (`2026-12-13-audit-guide-finding-labels-undefined.md`): readers given a vocabulary and no definitions drew the lines differently.

**Result.** A guide, `docs/research/team-memory-audit.md`: what a reader must not read before phase 1, what each level is for in words that name no kind of fact, how to answer a clearance cell, the kinds of sheet, and the steps.

**Consequence.** Without it the members' agreement would measure the vocabulary, not the benchmark. The two choices the reviews left open are stated as ordinary rows to answer.
