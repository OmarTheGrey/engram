---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/walk.ts
  - packages/core/test/unit/plane/one-in-sql.test.ts
supersedes: none
---

**What.** One event by an actor whose id a column keeps differently made the whole log fail verification, so no erasure receipt could be issued for anyone.

**Why.** The check holds each event's columns against its chained body, and a column kept U+FFFD, or on SQLite the text up to U+0000.

**Result.** Found when a receipt was asked for after an offboarding in such a log. A column now passes when it holds exactly what that database keeps of the body's id, and nothing else; the body is what the chain commits to.

**Consequence.** Before the card a caller who names itself could have done this to a log by one read. Older logs verify again. This entry first said that no new event could do it. The review showed one that could, by an export: see `2026-12-29-gv72-failure-a-quoted-name-broke-the-log.md`.
