---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW6
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The employee twin's MCP tools are one toolset, `twin`, with its own description budget of 2,000 characters; ADR 0060 amended, decided by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05.

**Why.** The 33 agent-profile tools took 6,358 of their 6,500 characters (ADR 0060, decision 2), and the plan adds a dozen twin tools.

**Result.** `twin_profile` is the toolset's first tool (220 characters). Every other toolset stays under 6,500 together (6,395 with `memory_write`'s mention of `facet` and `key`); the twin toolset is listed by default and trimmed by `--toolsets` as any other. Rejected: raising the one budget, which hides the twin tools' cost, and an opt-in toolset, which leaves an agent without the twin unless someone asks.

**Consequence.** A later twin card adds its tool to `twin` within the 2,000, or amends ADR 0060 again.
