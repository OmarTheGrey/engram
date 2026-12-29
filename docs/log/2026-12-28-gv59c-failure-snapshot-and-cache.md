---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0075-the-built-form-and-the-hooks-short-path.md
  - packages/cli/bin/engram.mjs
supersedes: none
---

**What.** Two ideas for the hook were built, timed and dropped: a start-up snapshot, and the compile cache.

**Why.** The card asks for each to be measured alone.

**Result.** In 31 alternated runs on a busy machine the snapshot saved about 25 ms of 125, but Node warns that starting a process from one is not verified, and its file is tied to one Node binary. The compile cache saved nothing on the hook's few files, and about 45 ms on a command.

**Consequence.** The cache is on for commands and servers only.
