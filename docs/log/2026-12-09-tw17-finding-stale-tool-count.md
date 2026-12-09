---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - AGENTS.md
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** AGENTS.md's `engram mcp` line says the agent profile lists "33 in seven toolsets"; it lists 49 tools in eight, card TW17's two included.

**Why.** Found while adding the responder's line; the count has not followed cards TW6 to TW16.

**Result.** Left as it is: the line belongs to card E8.18's wording and every twin card since; `agent.test.ts` holds the real list.

**Consequence.** For the orchestrating session's round close, with the other stale counts.
