---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - docs/decisions/XXXX-mcp-agent-profile.md
supersedes: none
---

**What.** Every route of the HTTP API maps to one tool (`ROUTE_TOOLS`), except /bypass; /scopes, /viewer and /health fold into memory_context; who-can-read's two routes are one tool; resolving a finding and a conflict stay two.

**Why.** One tool per route keeps the mapping checkable against the route table and each tool's description short; /bypass is a hook's record of a block, which an agent never makes.

**Result.** A test walks `ROUTES` and fails on a route with no listed tool or a stale entry: 33 tools in seven toolsets.

**Consequence.** A new route needs one line in `ROUTE_TOOLS` and a tool, or the test fails.
