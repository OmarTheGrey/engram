---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The independent review's whole-project runs at ae1b5d8a1, through the gate queue on a loaded machine. Core: 2 failed of 6,528 (the guard harness's Postgres run at 300 s, secrets.test.ts at 30 s). Server: 3 of 473 (leakage, noninterference twice, all 30 s). CLI: 11 of 1,821 and one suite-level EBUSY, in five files (doctor, doctor-review, operator-key, tui/twin, tui/screens).

**Why.** Every failure was a time limit, a screen not settling or a locked file.

**Result.** Each file then passed alone at its unchanged limit, except noninterference.test.ts, which met a 35 s Postgres stall alone and passed inside `make test-invariants`. secrets.test.ts needed two runs alone.

**Consequence.** After the fixes the whole server and CLI projects exit 0 (471 and 1,823 passed), and noninterference.test.ts passes alone.
