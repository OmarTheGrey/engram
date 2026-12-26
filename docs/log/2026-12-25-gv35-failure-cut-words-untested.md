---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
  - packages/tag/src/cut.ts
supersedes: none
---

**What.** Moving `memory_guard`'s cut words into `@engram/tag`, the import was left out, and the MCP tests passed: a guard cut at the rank would have answered with a ReferenceError. The type check found it.

**Why.** Card GV7's words for a cut at the fetch or the rank had no test over MCP; only the cut at the lock had one.

**Result.** A test drives `memory_guard` through an MCP client on a counting timer until the rank is cut, red without the import, and `@engram/tag` tests both sentences.

**Consequence.** None further.
