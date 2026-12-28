---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV68
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - fixtures/mutants/I4-rebuild-skips-first.json
  - research/tests/test_gate_mutation_audit.py
  - packages/core/src/events.ts
supersedes: none
---

**What.** The check before the merge ran all of pytest and one test failed: a frozen mutant of the gate mutation audit no longer applied to the code.

**Why.** The card's pages end at characters as well as rows, so the line the mutant changes in the replay of events moved. The fix pass had run only the claims, register and page tests of pytest, and said so.

**Result.** The mutant is written against the new line with the same fault: a rebuild skips the log's first event. No other mutant moved.

**Consequence.** The audit is run whole again before the merge and its result compared with the committed one. A card that edits audited code runs all of pytest after its last change.
