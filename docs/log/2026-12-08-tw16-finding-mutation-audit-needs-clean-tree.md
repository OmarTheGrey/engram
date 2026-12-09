---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/scripts/gate_mutation_audit.py
  - research/results/h1-gate-mutation-audit.json
supersedes: none
---

**What.** `research/scripts/gate_mutation_audit.py` refuses to run while a tracked file has uncommitted changes ("tracked files the copy takes have uncommitted changes"), and writes no results file.

**Why.** It copies the committed tree to mutate it, so a dirty file would be mutated from a state no commit holds.

**Result.** The row was rerun once the card's work was committed (the change entry gives its sha256).

**Consequence.** Rerun the audit on a clean tree.
