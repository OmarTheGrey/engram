---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/test/agent-fixes.test.ts
supersedes: none
---

**What.** ADR 0049 gains a dated amendment of decision 3 (AM23), accepted by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05.

**Why.** Decision 3 says neither pi nor the MCP server exposes promotion; the agent profile's `memory_promote` and `memory_approve` accept as the owner with source `user` under delegated authority (ADR 0060 decision 4). Card TW1's AM18 amended only the "Why" section.

**Result.** The amendment keeps decision 3's first sentence (any other source refused under `engram/promote/reviewer`), says the second holds for pi only, and states the limits from cards TW1, TW3, TW38 and TW7. Pair G17 now names AM23 beside AM18 rather than a new pair, since its subject is the same. Rejected: a separate pair, which would count one contradiction twice.

**Consequence.** None in code.
