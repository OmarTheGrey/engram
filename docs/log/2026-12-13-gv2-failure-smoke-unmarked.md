---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/perf_budget.py
  - Makefile
supersedes: docs/log/2026-12-13-gv2-failure-no-quiet-machine.md
---

**What.** The committed smoke result carried the card's id and figures with no marker saying it was a smoke. The entry it supersedes cited it; the smoke run it records stands, and the smoke file is deleted.

**Why.** Its narrowing was recorded in a field a reader had to know to look for.

**Result.** Finding 9; no smoke is committed, SMOKE=1 writes under .engram, and a narrowed table carries a status saying it is a smoke and not a result, at its top.

**Consequence.** Closed in the fix pass; no measured table was taken before it.
