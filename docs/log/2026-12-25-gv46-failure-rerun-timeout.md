---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV46
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - make rls-baseline
supersedes: none
---

**What.** Two reruns of `make rls-baseline` after the review stopped, past 750 and past 3,000 probes: no answer within `openPostgres`'s 35 seconds to one insert of an explanation row.

**Why.** Not known. The server cancels a statement, and ends an idle transaction, at 30 seconds; neither answer came. Load is not shown to be the cause: the second stall was inside a queue slot. Two later runs, each with a watcher started beside it, finished. The watcher writes only what it finds and has no heartbeat; the first run's log has no line of it, so it cannot show the watcher was running. A reply lost between Node and its worker thread would fit.

**Result.** No limit was changed. A failed run writes nothing. The first of those runs gave the earlier rows byte for byte; the second is committed.

**Consequence.** The transport deserves its own look.
