---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - packages/server/src/attest.ts
supersedes: none
---

**What.** The latency harness measured a guard on Postgres that no server serves: every statement took a round trip of its own.

**Why.** Its handle counts each statement, and forwarded the backend's read snapshot but not its prefetch, which card GV21 added later. `engram serve`'s own handle forwards both.

**Result.** A guard there waited for the database about 28 times, where a served one waits three. Every Postgres figure taken with this harness since card GV21 is too high, those of card GV68's table included. SQLite's are not touched. Nothing registered or committed rests on them. The handle now forwards the prefetch, and counts the same statements and rows.

**Consequence.** Postgres is measured again before anything is said of its service level. A wrapper of a handle has to forward what the backend offers; nothing fails when it does not, and the harness says so in no output.
