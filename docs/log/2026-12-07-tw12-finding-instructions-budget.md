---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW12
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/instructions.ts
  - packages/mcp/test/agent.test.ts
supersedes: docs/log/2026-12-06-tw12-finding-instructions-budget.md
---

**What.** The MCP server's instructions take 2,377 of their 2,500 characters with every toolset, down from 2,494.

**Why.** The review asked for room for card TW13's lines. The three twin lines were shortened: the guess line ("A twin fact you add is the twin's guess, never the person's own."), the interview line and the facet grant line ("twin_grant_facet: only when the user asks.").

**Result.** 123 characters remain; the instruction tests pass.

**Consequence.** Card TW13 has room for a line.
