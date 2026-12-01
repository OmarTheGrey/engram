---
date: 2026-12-01
author: claude-agent
type: change
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/server.ts
  - packages/mcp/test/review.test.ts
  - packages/mcp/test/leakage.test.ts
  - packages/cli/src/mcp.ts
supersedes: none
---

**What.** `memory_approvals`, `memory_approve` and `memory_reject`, listed only when the server is launched with `review` (`engram mcp --review`), each one call of the generated client as the launch actor with source model.

**Why.** The card asks for MCP tools for the same operations; condition C7's tool set must stay the four tools, so they are off by default, as `memory_supersede` and `memory_why_not` are.

**Result.** `packages/mcp/test/review.test.ts`, 4 tests, red first on `no tool named`: the tools are listed only when asked for; the queue is the launch actor's and an outsider's is empty, with no event; an agent's approval and refusal are each one deny under `engram/promote/reviewer`, the candidate left held; a malformed call is refused before the plane. The MCP leak suite probes the three tools and compares denied and missing ids for approve and reject.

**Consequence.** Nothing changes for a server launched without `--review`.
