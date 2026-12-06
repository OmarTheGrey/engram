---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0042-verified-actors.md
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/cli/src/mcp.ts
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** ADR 0042 gains a dated amendment of decision 4's MCP sentence (AM24, pair I11), accepted by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05.

**Why.** Decision 4 says every MCP tool call is the agent's with source `model`; under ADR 0060 decision 4 a governance call is the launch principal's with source `user`, in process and over `--server` with `ENGRAM_AUTHORITY_TOKEN`. ADR 0022 already said so (card E8.18); ADR 0042 did not. Card TW38's AM19 covered only the server side, a delegate key's source per act.

**Result.** Amended rather than left with a recorded reason, as the card allowed: the sentence is false as written for the default `engram mcp`. Content calls stay `model` everywhere.

**Consequence.** None in code.
