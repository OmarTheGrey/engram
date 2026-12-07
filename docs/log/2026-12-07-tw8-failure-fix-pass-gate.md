---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: TW8
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ui/test/confirm.test.ts
  - packages/cli/test/twin-confirm.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** The fix pass's first run of the seven projects failed three tests: the inspector's and the CLI's tests of a second confirmation of the same guess, and one embedded-Postgres test of `engram doctor` at its 30 s timeout.

**Why.** The new rule `engram/confirm/already` comes before the retired check, so a second confirmation of a confirmed guess now answers that it was confirmed already rather than that it is no guess; the two tests named the old rule. The doctor test ran while other builders' suites loaded the machine, as the entry of the build's gate run records.

**Result.** Both tests expect `engram/confirm/already`, the more precise answer; the three files pass alone, 47 tests.

**Consequence.** None for the code.
