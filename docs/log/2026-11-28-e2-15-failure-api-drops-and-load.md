---
date: 2026-11-28
author: claude-agent
type: failure
card: E2.15
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/stateful.test.ts
supersedes: none
---

**What.** The session dropped three times on API errors, a bash heredoc broke on quotes, and `rebuild equals incremental` timed out once in the full core run (39.9 s) under machine load.

**Why.** Load and the tooling, not the change.

**Result.** Work was committed after each step; the heredoc edit was redone with the Edit tool; the rebuild test passed alone (2 of 2).

**Consequence.** Nothing.
