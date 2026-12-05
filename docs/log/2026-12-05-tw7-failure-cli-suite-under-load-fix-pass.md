---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/parity.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** In card TW7's review fix pass gate run, `vitest --project @engram/cli` exited 1: 19 tests in two files failed, `parity.test.ts` with an EBUSY on a SQLite write-ahead log it was removing and `doctor.test.ts` with tests past their 30-second timeout.

**Why.** The machine ran other agents' suites at the same time; neither file touches what the fix pass changed in a way those tests read.

**Result.** Run alone, the two files pass: 80 tests. Every other gate of the run passed: core 5,359, server 273, mcp 301, view 16, ui 124, scripts 644, the invariants, the e2e suite (112), lint, lint-docs, api-check and the research tests (1,311).

**Consequence.** None.
