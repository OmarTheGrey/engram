---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW40
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - Makefile
  - packages/core/test/unit/plane/consent-declared.test.ts
supersedes: none
---

**What.** `make test-one T=packages/core/test/unit/plane/consent-declared.test.ts` printed "No test files found" and exited 0.

**Why.** The shell had started in `c:\Users\...` (a lower-case drive letter); vitest at the root matched no file against that path. From `C:/Users/...` the same command runs the file's six tests, as it did in the fix pass.

**Result.** The acceptance test was run from the upper-case path (exit 0, 6 passed) and in the core project (6 passed). An exit 0 with no file run would have passed the gate silently.

**Consequence.** A gate is read by its test count, not by its exit code alone.
