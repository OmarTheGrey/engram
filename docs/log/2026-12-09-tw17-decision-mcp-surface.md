---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/src/skill.ts
  - packages/mcp/skill/engram/references/loops.md
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** Over MCP the responder is the tools `twin_answer_evidence` and `twin_answer` and the prompt `engram_twin_answer`; nothing of the card was left off MCP.

**Why.** The lead's word of 2026-12-09: everything reachable over MCP, no exceptions. An MCP client has its own model, so it composes and the plane checks and records, as in pi.

**Result.** Both are content acts (a view of the person's own items; one model write into the person's scope, never shared), so neither is refused to a delegated agent and neither needs a confirm token. The client names its own model for the stamp. The twin toolset's budget rises from 2,600 to 2,850 by ADR 0060's amendment; the two tools take 314. A skill loop runs both, after a colleague's ask the example runner now makes.

**Consequence.** No exception entry is needed.
