---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/test/fresh.ts
  - vitest.shared.ts
  - scripts/test/temp.test.ts
supersedes: none
---

**What.** A vitest worker runs many test files and keeps the source it loaded (`isolate: false`).

**Why.** Each file had a process of its own that evaluated the source again: in the MCP project 352 modules 12,196 times, half its processor time.

**Result.** That project went from 248 and 238 seconds of processor time to 124, with its 493 tests. A file still starts with fresh test helpers, the run's environment and working folder, and, where it or the file before it replaces a module, every module fresh; the guard's test shows a file that changes all four and the next that meets none of it.

**Consequence.** A builtin's method or a listener a test changes is its own to put back. A kept connection is let go when the source is evaluated afresh, or it is a stranger to it: the first whole run failed so in five files.
