---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/live.ts
supersedes: none
---

**What.** Three shell steps failed on Windows: a commit message piped from a PowerShell here-string reached git as a path; `Set-Content -Encoding utf8` wrote a byte order mark into `packages/runner/src/live.ts`; and the POSIX shell refused every command as too long for the platform.

**Why.** Windows PowerShell 5.1 passes a piped here-string as an argument and writes UTF-8 with a mark; the worktree's long path fills the command line the harness wraps.

**Result.** Commit messages from a file (`git commit -F`), the mark removed before anything else read the file, and later edits made with the editor tool or written without a mark.

**Consequence.** None for the card; `make lint` checks the files.
