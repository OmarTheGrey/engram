---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/configs/leakage.json
  - packages/mcp/test/leakage-agent-profile.test.ts
  - packages/mcp/test/leakage.test.ts
supersedes: none
---

**What.** The agent profile's probes of `twin_answer` and `twin_answer_evidence` stay in their own suite and are not folded into `h1-leakage.json`.

**Why.** The row's MCP surface is card E8.16's `packages/mcp/test/leakage.test.ts`, the server as condition C7 lists it; the agent profile's suite (card E8.18) has no recorder. Folding it in would redefine the row's MCP count for all 49 tools, a change of one registered row's meaning beyond this card.

**Result.** The agent-profile suite probes both tools as every probe actor, the listing included, and passes with no leak; the HTTP, CLI and TUI rows of h1-leakage count the routes and the command.

**Consequence.** For the orchestrating session: whether the row should count the agent profile.
