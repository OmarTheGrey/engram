---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** ADR 0034 gains a dated amendment of decision 8 (AM22, pair G24), accepted by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05.

**Why.** Decision 8 says no MCP tool changes a grant because an agent's actor is model-sourced; under ADR 0060 decision 4 the agent profile's `memory_grants` is made by the owner with source `user`, and the plane allows it.

**Result.** The amendment says where decision 8 still holds (pi, the c7 profile, `--authority model`, `--http` with credentials), what bounds a delegated grant (cards TW1, TW38 and TW3), and that "never by an agent" now means never by an agent acting as itself. No accepted sentence was edited. Rejected: editing decision 8 in place, which the card forbids.

**Consequence.** None in code; ADR 0060 stands.
