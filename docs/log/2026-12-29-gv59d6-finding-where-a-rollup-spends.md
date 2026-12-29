---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/log/cut.ts
  - "make speed ENTRY=\"cli/log rollup\""
supersedes: none
---

**What.** `engram log rollup` of 90,000 reads and 895,000 explanation rows was measured part by part, and against the same work with no Engram code.

**Why.** It is the longest command there is: 77 seconds before this card and 44 to 51 after, on a busy PC.

**Result.** @ROLLUP@

**Consequence.** No step is a large part alone, so none is moved to a thread: the compressing needs the signed root, which its file begins with, and the commit waits for the file. The rest is the disk's and SQLite's.
