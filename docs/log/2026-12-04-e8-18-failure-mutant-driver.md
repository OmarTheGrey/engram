---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** A mutation driver crashed printing its result and left a mutant in place twice.

**Why.** Python run with -I ignores PYTHONIOENCODING, and the restore came after the print.

**Result.** The source was restored from git each time (it had no uncommitted change); the driver now restores in a finally.

**Consequence.** nothing beyond the fix.
