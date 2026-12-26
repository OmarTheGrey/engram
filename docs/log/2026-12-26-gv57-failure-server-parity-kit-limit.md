---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/noninterference.test.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** A second whole `make test-invariants`, at 12c905c9c, passed 121 of 121 in core and 51 of 52 in the server. The noninterference test of a bent `events[]` difference ran past its 30 second limit on Postgres. No assertion failed.

**Why.** Not found. The same test passes on SQLite in about 1.8 seconds.

**Result.** Times on Postgres, in seconds, each over the limit: card GV57 30.7, then 37.6 and 33.2 by name; the merged code, 9d95107c7, 33.7 and 39.3 by name; saved runs of cards GV11 37.4, GV21 31.6 and 34.2, GV24 31.0, GV35 30.9 and 61.7.

**Consequence.** Card GV57 merges with this failure stated, since the merged code fails alike. Card GV54, item 17, takes the test. No limit was raised.
