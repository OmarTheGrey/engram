---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference.test.ts
  - packages/core/test/property/deadline.test.ts
supersedes: none
---

**What.** Limits the review named. Card GV31's noninterference kit never builds a server on the text index and its only deadline is a minute, so cut.rule and cut.stage under the index, and card GV52's live-first order, are argued in disclosure.ts but not exercised by the fourteenth property (pre-existing for card GV5's fetch cut). The thirteenth property simulates the lock's wait with the timer alone.

**Why.** The kit's servers predate the index option; a held lock needs a second connection.

**Result.** The second limit is closed here: a plane-level test holds the log's lock from another connection (BEGIN IMMEDIATE on SQLite, the advisory lock on Postgres) and a 20 ms guard is cut at the lock with nothing recorded, then answers in full once released. The first is left.

**Consequence.** A follow-up card may add an index server to the kit.
