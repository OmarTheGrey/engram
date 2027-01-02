---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/test/db/contract.ts
supersedes: none
---

**What.** `migrate` refuses a log that holds a migration it does not know, or knows by another name, and applies nothing to it (GV54 item 23).

**Why.** Every surface's opener refused such a log already; a script that called `migrate` alone wrote to it, and its items then lay in no scope anyone reads (docs/log/2026-12-28-gv67-finding-migrate-takes-a-newer-log.md).

**Result.** The refusal names the migrations and says to update Engram. It is judged before the first migration and again under each one's lock, since a newer Engram may be migrating the same log. Held on both backends.

**Consequence.** Two branches that take one migration number now refuse each other's logs, where the second used to go on without its own.
