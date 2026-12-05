---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** Five files edited through a Python script on Windows were written with CRLF line endings.

**Why.** Python's text mode writes the platform's newline unless told otherwise; git warned that it would replace them.

**Result.** The files were rewritten with LF before any commit, and later scripted edits pass `newline=''`.

**Consequence.** None in the branch.
