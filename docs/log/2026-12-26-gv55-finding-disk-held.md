---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV55
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/embedded-postgres.ts
  - "make rls-baseline"
supersedes: docs/log/2026-12-25-gv46-failure-rerun-timeout.md
---

**What.** The two stalls of card GV46's reruns were very likely the disk's: a third-party memory cleaner flushed the system volume while holding it exclusively, and the server's insert waited inside Windows.

**Why.** Windows logged the two holds, 46 and 105 seconds (NTFS event 157); each stall ended within seconds of one, and another card's server failed at the second. The two runs that finished met no hold over 30 seconds. Watched through a later hold, one insert took 14 seconds and ended with it, the server's process busy in no wait of its own, while another connection was answered.

**Result.** Not reproduced at 35 seconds on demand. A process inside a system call cannot act on the server's 30-second cancel, so its silence proved nothing. The transport was not the cause.

**Consequence.** Check event 157 before reading a time-limit failure. No limit changed.
