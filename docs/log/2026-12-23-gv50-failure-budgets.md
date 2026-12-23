---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/instructions.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The first wordings of items 1 and 5 exceeded the tested budgets: the instructions at 2,507 of 2,500 characters and the tool descriptions at 6,827, then 6,804, of 6,800. Two older lines and two descriptions were shortened without losing a rule. An existing test that called edit-scope with no token now uses the two calls.

**Why.** The budgets are tight by design (the lead's amendment of 2026-12-04, D).

**Result.** All MCP tests pass.

**Consequence.** None.
