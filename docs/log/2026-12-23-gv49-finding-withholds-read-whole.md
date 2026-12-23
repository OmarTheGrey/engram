---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/withhold-table.ts
supersedes: none
---

**What.** On a log that has ever held a withhold, every read reads the whole withholds table (`SELECT ... FROM withholds ORDER BY set_seq`), one row per withhold of every person.

**Why.** The review of card GV49 noted it. Each person's rows are bounded, but the table grows with the number of persons, so the guard path's cost grows with the organisation rather than with what the reader can reach.

**Result.** Not changed here: a seek by the owners in reach (the reader's scopes and the owners of items granted to it) needs the read path's owner set before the withhold check, a change to the guard path's plan list (GUARD_PATH) on both backends.

**Consequence.** A candidate for the guard path's next performance card; recorded in the follow-up pool.
