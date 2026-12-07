---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/src/agent/tools.ts
supersedes: docs/log/2026-12-06-tw11-decision-mcp-two-tools.md
---

**What.** The twin toolset's description budget rises from 2,000 to 2,400 characters (ADR 0060's amendment of 2026-12-07), and card TW11's two tools, `twin_withhold` and `twin_withholds`, are shortened to 305 characters together; with card TW13's `twin_ask` the toolset takes 2,299.

**Why.** After cards TW8, TW12 and TW13 merged, 7 characters were left. One tool cannot carry both: its routes sit on both sides of ADR 0060's division (withhold and pause act as authority; the list, release and resume as content), and a test holds each tool to one side.

**Result.** Every description stays under 300; the rest of the profile stays at 6,494 of 6,500; the instructions stay under 2,500. The MCP project passes (326 tests).

**Consequence.** Later twin cards share 101 characters, or amend the budget again.
