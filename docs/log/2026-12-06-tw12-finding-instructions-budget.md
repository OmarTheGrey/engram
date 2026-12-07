---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW12
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/instructions.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The MCP server's instructions take 2,494 of their 2,500 characters with every toolset after card TW12's one line ("twin_grant_facet shares a facet only when the user asks."); before it, 2,435. The twin toolset's descriptions take 1,614 of 2,000, the rest 6,494 of 6,500.

**Why.** Measured from `instructionsFor` and `agentTools` while fitting the line.

**Result.** Six characters remain; the next card that adds an instructions line needs to fold lines or amend ADR 0060's decision 10 budget.

**Consequence.** Named for cards TW13 and later twin tools.
