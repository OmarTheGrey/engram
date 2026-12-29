---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/projection-rows.ts
  - packages/core/test/property/replay-rows.test.ts
  - packages/core/test/unit/replay-work.test.ts
  - "make speed ENTRY=\"cli/log rebuild\" BACKEND=postgres"
supersedes: none
---

**What.** `engram log rebuild`, an open that finds the projection lost, and the projection's check hold a replay's rows in memory, within bounds, and write them many to a statement, in the one transaction as before.

**Why.** The baseline's rebuild took seven minutes on Postgres for 100,000 events, against seven seconds on SQLite.

**Result.** On the same log Postgres is asked 534 times in place of 110,548 and answers in seven seconds; SQLite runs 30,622 statements in place of 350,293, in about half the time. The rule that projects an event is the same code an append runs. The rows are those of the replay before, kept as a frozen copy, over generated, hand edited, sealed, shredded and erased logs on both backends.

**Consequence.** A table added to the projection is written through `ProjectionRows`, or by a statement that reads no table a replay may still hold.
