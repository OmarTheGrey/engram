---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/hits.ts
  - docs/tasks/GV59.md
supersedes: none
---

**What.** A guard's time still grows with the partitions its asker may read, as much as before this card.

**Why.** Part b's baseline found the growth, and asked whether this card moves it.

**Result.** Three runs an arm in turn on one log of 10,000 items, each figure the median run's median. From 1 to 200 partitions with eight words, SQLite went from 19.2 to 45.1 ms before and from 14.3 to 39.9 after; Postgres from 19.0 to 27.8 and from 23.5 to 34.9. SQLite is lower by about 5 ms at both ends, Postgres higher by 5 to 7 for its plans. Rows fell from 848 to 538. The PC was in use.

**Consequence.** The growth is the fetch's: it seeks a posting for each partition and word, 1,600 at the end. It needs its own fix, in GV59d.
