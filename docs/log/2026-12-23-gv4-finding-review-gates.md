---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/tests/test_h3_erasure_residue.py
  - research/results/h2-perf-budget-samples.jsonl
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** The independent review's gate results, as it reported them. Two gates fail on the branch, both expected: `make perf-budget CHECK=1` refuses, since an allowed write now runs one statement more (the epoch's upsert) than the committed samples record; and the erasure-residue test's migration-count pin fails until the merge step regenerates the two residue rows for migration 15. The epoch's timing channel stays open for card GV8; answers do not move, and neither timings nor `principalStats` are served.

**Why.** Both follow from the card's own change, as the round's addendum foresees.

**Result.** Accepted. The fix pass adds no statement: the drops run in memory.

**Consequence.** Backlog: `make perf-budget MEASURE=1` and the residue rows at the merge step.
