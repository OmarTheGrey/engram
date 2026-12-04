---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent-fixes.test.ts
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/src/instructions.ts
supersedes: none
---

**What.** Review finding 6: under --toolsets, a description and two next: lines named tools the session did not list.

**Why.** A model told to call a tool it cannot see wastes calls.

**Result.** next: lines render per listing (`nextLine`), memory_write's description names no other toolset's tool, and the governance and token instruction lines appear only when such tools are listed. Tested at every single toolset, none and all; fails with the hold line's clause unconditional.

**Consequence.** nothing
