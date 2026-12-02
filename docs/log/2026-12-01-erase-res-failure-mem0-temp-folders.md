---
date: 2026-12-01
author: claude-agent
type: failure
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/test/mem0/sealed.test.ts
  - packages/bench/test/residue/check.test.ts
supersedes: none
---

**What.** The new Mem0 tests failed in cleanup with EPERM: Mem0 keeps its SQLite files open until the process ends, and Windows will not remove an open file.

**Why.** `runResidueCheck` without a work folder removes its own, and the wrapper test removed its folders strictly.

**Result.** The check's Mem0 runs take a work folder the test removes leniently, as the script and `mem0.test.ts` do; the wrapper test removes leniently.

**Consequence.** None; known since card X19 (`docs/log/2026-11-28-x19-failure-mem0-open-files.md`).
