---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The agent profile's description budget, the twin toolset apart, is 6,800 characters (was 6,500), and the MCP tools name the ingest reader `reader`, not `source`.

**Why.** The profile held 6,494 of 6,500, so no new tool fit; trimmed, `memory_approve_batch` and the queue's filter take 254. The listing test refuses a parameter named `source`, since it reads as the actor's source. Card TW11 raised the twin budget the same way. The CLI keeps `--source`, the flag the card names, for a person at a terminal.

**Result.** ADR 0060's amendment of 2026-12-08 records both; the profile takes 6,748 and every description stays under 300.

**Consequence.** The lead may overturn the budget; the next tool needs room again.
