---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/operator-key.test.ts
supersedes: none
---

**What.** One run of the `@engram/cli`, `@engram/ui` and `@engram/view` projects together timed out one test, "names the key's id and the log's keys under it, never the key" in `packages/cli/test/operator-key.test.ts`, at 30 seconds.

**Why.** Other builders ran test suites on the machine at the same time; this card does not touch the operator key.

**Result.** Run alone, the file's 13 tests pass.

**Consequence.** None.
