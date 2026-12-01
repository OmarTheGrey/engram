---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/cli/test/mcp-server-source.test.ts
  - packages/server/src/routes.ts
supersedes: docs/log/2026-12-01-e8-8-finding-mcp-source-over-server.md
---

**What.** The orchestrator's decision, under the lead's delegation, resolving the finding: `engram mcp --server <url>` (or with ENGRAM_SERVER_URL) starts only when the credential it sends is model-sourced. At startup it asks GET /viewer, which now says whether the viewer is the credential's actor (`credential`), and refuses with exit 2, naming `engram key create --source model`, when that actor's source is not model, or when the server answers 401.

**Why.** It keeps the surface and ADR 0042 (the server stamps the key's source) and makes the MCP promise, every call with source model, true over HTTP. A waiver server believes the sent source.

**Result.** `mcp-server-source.test.ts`: a user token and no token are refused; a model token starts, `memory_write` lands as model content, `memory_approve` is denied. Skipping the check, or accepting user, fails it.

**Consequence.** The help, AGENTS.md and CLAUDE.md say so.
