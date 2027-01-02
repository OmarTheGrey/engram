---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/log/cut-work.test.ts
  - packages/core/src/log/sqlite-bytes.ts
supersedes: none
---

**What.** A rollup read SQLite's file through a memory map, which made it about a fifth faster. The review found that a word deleted and reclaimed meanwhile stayed in the file. The map is taken out.

**Why.** Windows does not shorten a file another handle has mapped, and SQLite passes over that error. The map stayed between a run's parts, when the lock is free and another process may reclaim.

**Result.** With the map, a reclaim between two parts said `truncated: true` and left 1.3 MB past the last page, the deleted word in it. Without it, nothing is left. The case is a test. A read error would also have ended the process.

**Consequence.** Erased means erased comes before speed. Whatever keeps a file long, `reclaimSqlite` should not say it was cut: a failing test for that goes to card GV75, which rewrites it.
