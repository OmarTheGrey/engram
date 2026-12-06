---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW12
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/grants.ts
supersedes: none
---

**What.** Edits made with Python's text mode on Windows wrote CRLF line endings into four TypeScript files, and a Python script read `/tmp` as a different folder than Git Bash's `/tmp`.

**Why.** Python opens files in text mode with the platform's newline on write unless `newline=""` is given; Git Bash maps `/tmp` to its own temporary folder, Python to `C:\tmp`.

**Result.** The endings were converted back to LF before any commit (`file` showed plain ASCII text); later scripts used `newline=""` and absolute paths in the session's scratch folder.

**Consequence.** Edits by script on this machine pass `newline=""`.
