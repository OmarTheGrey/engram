---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/bench/guard-deadline.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** Two whole core runs on the fixed code exited 1. Both: the guard harness's Postgres run, and this card's SQLite deadline cells, at 300 s. The second also: secrets.test.ts admitted a quadratic rule it must refuse.

**Why.** Alone, the Postgres run takes 61 s and the SQLite cells 4 s. Vitest does not stop a test past its limit, so the Postgres run likely went on working in the same process and starved the cells after it. The admission verdict is a ratio of wall-clock timings.

**Result.** All pass alone. The deadline cells moved to a file of their own, guard-deadline.test.ts, with their assertions and limits unchanged. The admission test, older than this card, is card GV54's item 10.

**Consequence.** A slow harness run goes last in its file or in its own.
