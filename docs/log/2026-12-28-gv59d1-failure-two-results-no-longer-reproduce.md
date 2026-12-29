---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-ablations.json
  - research/results/gv-rls-baseline.json
supersedes: none
---

**What.** Two committed results no longer come out byte for byte after the guard's change (review finding B5).

**Why.** Both record the work a guard does beside its answers: the ablations' batched and deadline cells their statements and rows, the row-level security comparison its work per question. The card made that work smaller, and its own checks never ran the two.

**Result.** The review found every judged share the same in both. They are not rerun yet: the PC is held by another measurement, and the fixes for B1 to B4 move the counts again.

**Consequence.** Both are rerun by their manifest commands once the PC is free, compared figure by figure, and recorded as measurements. The card does not merge before.
