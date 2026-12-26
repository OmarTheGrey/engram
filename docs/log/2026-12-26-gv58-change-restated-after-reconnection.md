---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV58
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/server/test/durability-restated.test.ts
supersedes: none
---

**What.** A served log reads its durability mode again after its Postgres connection was made again, not only when it opens.

**Why.** Card GV21's reconnection keeps one handle across a server restart, and a server restarted with `fsync` off would have been stated as `full` on GET /viewer until Engram was restarted.

**Result.** The handle's session number (`Db.session`, card GV21) says when to read again: one statement for each new session, none otherwise. The new test turns `fsync` off, ends the connection and asks: `full` before this change, `unsynced` with it.

**Consequence.** A server whose configuration is reloaded while its connections stay is still stated as it was at open; the card says so. While the mode cannot be read, GET /viewer leaves it out.
