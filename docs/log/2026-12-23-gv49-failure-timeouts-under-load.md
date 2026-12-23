---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the full core run, card GV2's tiny harness run on Postgres (`guard-harness.test.ts`, "the harness, run tiny") passed its 300-second limit: 411 seconds, while four other agents ran their suites on the machine.

**Why.** Load: the run shares the embedded Postgres server with the rest of the core project, and the machine was busy.

**Result.** The file's tiny runs, alone, passed on both backends in 125 seconds. The rest of the core project passed (6,063 tests).

**Consequence.** Logged once, as the round's addendum asks; no code change.
