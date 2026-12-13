---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - docs/decisions/0071-every-person-act-through-the-mcp.md
  - docs/tasks/GV11.md
supersedes: none
---

**What.** The plane cannot verify that a person accepted a form elicitation; it can only require the recorded acceptance.

**Why.** ADR 0073 decision 1 refuses a delegated label override or grant widening unless the client's elicitation was accepted.

**Result.** `askFirst` in `packages/mcp/src/agent/tools.ts` asks through the MCP client and sends `asked: "elicitation"` in the request body when the answer is accept. The server receives a field, not proof: any holder of the delegate credential could send it. So card GV11 makes core refuse those acts without the clause, and states that the guarantee rests on the MCP server holding the authority credential apart from the agent.

**Consequence.** Card GV11's amendment to ADR 0071 and card GV26's assurance case name this limit.
