---
date: 2026-12-01
author: claude-agent
type: finding
card: E8.8
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/server.ts
  - packages/server/src/auth.ts
  - packages/cli/src/mcp.ts
supersedes: none
---

**What.** Review finding E8.8-3's path is not the approval tools' alone: under `engram mcp --server <url>` with a user-sourced ENGRAM_TOKEN, `memory_write` and `memory_supersede` write with the token's source, so model content lands as user content.

**Why.** Asked whether another MCP tool has the path. It predates this card: a credentialed server replaces any sent source (ADR 0042 decision 4).

**Result.** Not fixed here: refusing `engram mcp --server` would remove a documented surface outside this card. Reads and explain do not depend on the source.

**Consequence.** For a later card: refuse `engram mcp --server`, give it a model-sourced key, or let the server keep a sent model source. Until then MCP writes are model-sourced in process only.
