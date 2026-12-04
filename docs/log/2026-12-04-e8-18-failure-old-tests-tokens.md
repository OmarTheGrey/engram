---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** Earlier tests that called memory_approve, memory_promote, memory_grants and a closing memory_supersede in one call failed once those take tokens.

**Why.** They assumed one call per act.

**Result.** They make the two calls, and the end-to-end test asserts the plan first.

**Consequence.** nothing beyond the fix.
