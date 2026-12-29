---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/test/unit/audit/report-work.test.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** An audit statement verifies the log once and reads each event's body once.

**Why.** Opening the console's log page took 14 to 15 seconds in the baseline, nearly all of it `POST /audit/export`. The route verified the chain, the statement verified it again, every body was then read, written out and parsed twice, and the oracle replayed every event for the policy's hash alone.

**Result.** The events are counted from the walk that verifies them, and the oracle runs only when an actor is declared to it. In turn on one busy PC, on the baseline's 100,000 events on SQLite (command in `docs/tasks/GV59.md`): 19.5 s before, 5.9 s after. The statement's bytes are the ones the code before gives, for four askers, under redaction and shredding, on both backends.

**Consequence.** What is left is the verification itself, which stays whole.
