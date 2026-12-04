---
date: 2026-12-04
author: claude-agent
type: change
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/src/agent/profile.ts
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/src/instructions.ts
  - packages/mcp/src/resources.ts
  - packages/mcp/test/agent.test.ts
  - pnpm exec vitest run --project @engram/mcp
supersedes: none
---

**What.** The MCP server gains an agent profile: every route of the HTTP API but /bypass as one of 33 tools, with annotations, structured content, a next: line on every error, server instructions, three resources, confirm tokens, delegated authority and an extraTools registry; `engram mcp` defaults to it, and `--tools c7` keeps condition C7's four.

**Why.** The lead's requests of 2026-12-04: an agent on any MCP harness must be able to use the whole platform with no human step.

**Result.** `packages/mcp/test/agent.test.ts`, 29 tests, pass; the MCP project passes whole (the gate list in the PR). The 33 descriptions take 5,859 characters, the instructions 1,908.

**Consequence.** Card E8.19 builds its installer and skill on these tool names; card E8.20 adds the CLI-only operations as extraTools.
