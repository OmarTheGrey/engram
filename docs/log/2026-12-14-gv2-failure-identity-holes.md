---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - research/scripts/perf_budget.py
supersedes: none
---

**What.** The identity check compared a new part only with the header, where an engine not run (null) agreed with anything, so a Postgres version change between two later parts passed; the backends' settings were recorded and never compared; the embedded Postgres helper, which sets the server's flags, was outside every hash; and the head commit was compared, so committing a log entry between parts refused a resume. The sampler also set aside every WMI host by name, dropping other programs' WMI load.

**Why.** Each was a case the earlier fix did not test.

**Result.** A new part's identity folds with every earlier part's, a value first seen binding; the settings and the helper's hash are compared; the head commit is recorded only; others' load is read from Windows' own process list, no process set aside.

**Consequence.** Closed in the third fix pass.
