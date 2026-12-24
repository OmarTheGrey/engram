---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/timing-parity-route.test.ts
supersedes: none
---

**What.** To show the route property failing on the base, the source changes were saved with `git diff > file` in PowerShell, checked out, and the patch applied back; `git apply` refused it.

**Why.** Windows PowerShell 5.1 writes a redirect as UTF-16 with a byte order mark and CRLF line ends, which git does not read as a patch.

**Result.** The file was read as UTF-16 and written as UTF-8 with LF ends; it then applied cleanly and the tree was as before.

**Consequence.** Save a patch through bash, or with an explicit encoding.
