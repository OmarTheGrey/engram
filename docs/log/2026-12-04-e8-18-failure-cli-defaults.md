---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/commands.test.ts
  - packages/cli/test/supersede.test.ts
  - packages/mcp/test/supersede.test.ts
supersedes: none
---

**What.** Twelve CLI tests and one MCP test failed after the default became the agent profile.

**Why.** The help literal, two --supersede tests that expect memory_supersede last, the MCP screen's frames and the Try it tool list assumed the c7 profile.

**Result.** The help literals carry the new lines; the --supersede tests pass --tools c7; the frames and the Try it list were updated.

**Consequence.** nothing beyond the fix.
