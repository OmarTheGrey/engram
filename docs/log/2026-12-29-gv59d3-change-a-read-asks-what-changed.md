---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
  - packages/core/src/plane/store-marks.ts
supersedes: none
---

**What.** A read asks its store what changed and reads only that. The baseline's calls were timed by hand over 10,035 files, before and after in turn. Card GV59's own table is the measurement of record.

**Why.** Every read listed the whole folder first, and one with text listed it twice.

**Result.** `POST /read` went from 28.5 seconds to 152 milliseconds, a read by id from 13.1 seconds to 132 milliseconds, `/scopes` from 12.3 seconds to 192 and the background adoption from 10.7 seconds to 133. `engram read` went from 23.1 seconds to 2.3, and 2.0 of those are the command's own start. The items returned are the same.

**Consequence.** The budget of 100 milliseconds for a warm route is missed at this size: one system call for each file stops it. The start of the command is card GV59c's.
