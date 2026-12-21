---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** In the whole `@engram/server` project run, `packages/server/test/leakage.test.ts`'s test that a denied id and a never-held id answer alike timed out at 30 seconds (378 passed, 1 failed). Run alone, the file passes: 19 tests in 72 seconds.

**Why.** Load: the noninterference property runs beside it in the same project, on SQLite and embedded Postgres, while other agents run their own suites on the machine.

**Result.** No change to either test; the timeout is the shared 30 seconds of `vitest.shared.ts`.

**Consequence.** A full run under load may need the file rerun alone, as the builder brief's practical notes say.
