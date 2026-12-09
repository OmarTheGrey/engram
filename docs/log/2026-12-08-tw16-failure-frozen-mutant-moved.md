---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - fixtures/mutants/I1H-erase-active-only.json
  - research/tests/test_gate_mutation_audit.py
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** `research/tests/test_gate_mutation_audit.py` failed: the frozen mutant `I1H-erase-active-only` names the line `const doomed = projected.filter((i) => i.scope === person);` of `offboard.ts`, which card TW16 had widened in place to take the leaver's questions too, so the mutant applied nowhere.

**Why.** The gate mutation audit (card X16) mutates committed code by exact strings, and its row is registered.

**Result.** The line is kept as it was and the leaver's questions are appended to `doomed` after it, so the mutant applies once again and the fixture and the audit's bytes stay as they were; the research suite passes (564 tests).

**Consequence.** A card that edits a line a frozen mutant names keeps that line or rewrites the mutant with a measurement.
