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

**What.** Two whole core runs on the fixed code exited 1: the guard harness's Postgres run and this card's SQLite deadline cells at 300 s, twice, and secrets.test.ts admitting a quadratic rule it must refuse, once.

**Why.** Alone, the Postgres run takes 61 s and the SQLite cells 4 s. Vitest does not stop a test past its limit, so the Postgres run likely went on working in the same process and starved the cells after it. The admission verdict is a ratio of wall-clock timings.

**Result.** All pass alone. The deadline cells moved to a file of their own, assertions and limits unchanged; in the next whole run they pass and only the harness's Postgres run fails, as in card GV24's runs. It and the admission test, both older, are card GV54's items 11 and 10.

**Consequence.** A slow harness run gets its own file.
