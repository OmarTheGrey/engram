---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/log/2026-12-24-gv19-decision-cut-checks-projection.md
  - docs/log/2026-12-24-gv19-finding-final-review-points.md
  - packages/core/src/log/snapshot.ts
supersedes: none
---

**What.** Card GV19's cut-checks decision entry overstates two things, as its final review found. Guard latency during a cut does change: the compare holds the log's lock for about 3 to 5.5 of a cut's 8 to 11 seconds, and builds an in-memory SQLite copy of the log to compare against. On Postgres the compare sends no statement under the lock, so `idle_in_transaction_session_timeout` can end the cut.

**Why.** Entries are not rewritten; this one states what holds beside it.

**Result.** The third point, `snapshotChars` undercounting, is fixed: it now counts the payload's frame and is never under the JSON's length.

**Consequence.** The keep-alive and the per-posting statements are left to the next follow-up card (GV53.md, rows 15 and 17).
