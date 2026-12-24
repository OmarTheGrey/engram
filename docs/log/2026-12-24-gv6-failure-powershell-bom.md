---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
supersedes: none
---

**What.** Rewriting postgres.ts with PowerShell 5.1's `Set-Content -Encoding utf8` put a byte order mark at its start.

**Why.** Windows PowerShell's utf8 encoding writes one; the repository's files have none.

**Result.** Caught by reading the first bytes, stripped at once; every later rewrite on this branch went through .NET's `WriteAllText`, which writes none.

**Consequence.** None for the code; worth knowing on this machine.
