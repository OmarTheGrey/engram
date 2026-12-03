---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/server/test/procedures.test.ts
supersedes: none
---

**What.** Two failures on the fix pass: the first `admitProcedure` threw its refusal synchronously, so the test's `rejects` saw no promise; and the route test spread a typed item over defaults, which `tsc` refused (TS2783) after it was committed.

**Why.** A function returning the plane's promise must throw inside an async body; a fixture item typed as a whole MemoryItem names every field it overrides.

**Result.** `admitProcedure` is async; the spread is typed as a partial item (commit 6a6f3eba). Both test files pass and `tsc` is clean.

**Consequence.** None.
