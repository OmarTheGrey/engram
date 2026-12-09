---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** Files edited by Python in text mode on Windows were written with CRLF line endings.

**Why.** Python's default newline translation; the repository is LF.

**Result.** Each was converted back to LF before every commit; no CRLF reached a commit.

**Consequence.** Scripted edits now pass `newline=""`.
