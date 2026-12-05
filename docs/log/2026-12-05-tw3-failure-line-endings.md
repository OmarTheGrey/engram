---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - .gitattributes
supersedes: none
---

**What.** Edits made with a Python script on Windows rewrote eight files with CRLF line endings.

**Why.** Python's text mode writes the platform's line ending unless `newline=""` is given, and the repository keeps LF (`* text=auto eol=lf`).

**Result.** Git warned on `git diff`; the endings were put back to LF before any commit and the scripts reopened files with `newline=""`. No committed file changed.

**Consequence.** Scripted edits on Windows open files with `newline=""`.
