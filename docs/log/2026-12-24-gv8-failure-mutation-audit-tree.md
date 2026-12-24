---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV8
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/gate_mutation_audit.py
  - research/results/h1-gate-mutation-audit.json
supersedes: none
---

**What.** The gate mutation audit's row was rerun twice before it reproduced. The first refused at once: tracked files had uncommitted changes. The second ran 742 seconds and stopped at a mutant: the working tree's status changed during the run, because log entries were being written meanwhile.

**Why.** The audit copies the committed tree and checks the tree's status before each mutant, so nothing may change in the worktree for its whole run.

**Result.** Rerun on a committed tree left untouched: OK in 524 seconds, byte for byte.

**Consequence.** Commit first and leave the worktree alone while the audit runs.