---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/reach.test.ts
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/hook.test.ts
supersedes: none
---

**What.** Subprocess tests of the CLI project timed out at 30 s with other agents on the machine. The independent review's run met eight files (doctor, doctor-review, hook, import-export, subject-export, the TUI's actor switch, parity, twin); the fix pass's run met one, the TUI reach test's palette case; the core run met the guard harness, the gitleaks admission and the guard plans on Postgres, as the earlier load entry records.

**Why.** Load: each is a wall-clock bound on a subprocess or a Postgres statement.

**Result.** Run alone, each passes: the review's eight with two workers, the reach test (59 tests), guard plans with secrets (256) and the harness (33), with the fixes in place. The CLI project otherwise passed 1,809 tests.

**Consequence.** None for the card.
