---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/profile.ts
  - packages/cli/src/mcp.ts
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** Two actors for the one launch principal: content with source model, governance acts with source user, behind `--authority delegated|model` (default delegated); over --server the authority actor uses ENGRAM_AUTHORITY_TOKEN, checked at start; over --http with credentials, model only for now.

**Why.** The lead's amendment: governance must be the agent's, while content provenance stays honest. An HTTP session credential would need a configured delegate key, which no installer writes yet.

**Result.** Tested: a delegated grant and approval are allowed, the owner's own approval denied (ADR 0026), the same acts under model denied; end to end over a credentialed server.

**Consequence.** Backlog row "Delegated authority over the MCP's HTTP transport".
