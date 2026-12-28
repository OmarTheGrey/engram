---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV68
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/serving.md
  - packages/core/src/db/sqlite.ts
supersedes: none
---

**What.** While a cut checks the whole log it holds the write lock, and a writer or a guard made then does not wait for it: on SQLite it fails with `database is locked`.

**Why.** A handle waits five seconds for the lock. The review met it at 100,000 events; `docs/serving.md` said that writers wait.

**Result.** With the lock held by a second handle, a guard failed after 5.6 seconds and a write after 11, since a write asks for the lock twice. A guard needs it because it records its read. On Postgres the limit is the statement timeout, 30 seconds; that was not timed.

**Consequence.** The page now says so, and advises a run when nobody is asking. Shortening the time the lock is held is card GV59's.
