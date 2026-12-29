---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
  - packages/core/src/plane/store-marks.ts
supersedes: none
---

**What.** ADR 0077 is accepted after one review. Commands run one at a time now have a bound in time: a day.

**Why.** They had a bound of 256 commands and none in time, since nothing runs between them. Someone who runs one command a week would have waited years for a change no stamp shows.

**Result.** The first command 24 hours after some part of the store was last read reads all of it. Over more than 1,000 files it says so on stderr first. An operator reads in one sentence what can be missed and for how long.

**Consequence.** On a store of 10,000 files that one command takes 5 to 12 seconds, and up to 18 from a cold disk. A full check on demand is on every surface: the command, both routes, the MCP tools, the console and pi.
