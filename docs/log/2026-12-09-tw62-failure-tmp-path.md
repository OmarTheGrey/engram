---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-09-tw62-failure-rebase-onto-tw19.md
supersedes: none
---

**What.** A merge script written to `/tmp` from Git Bash could not be read by Windows Python (`FileNotFoundError`).

**Why.** The two resolve `/tmp` to different folders on Windows.

**Result.** The script's files moved to the session's scratchpad, named by a Windows path both read.

**Consequence.** Scratch files go in the scratchpad.
