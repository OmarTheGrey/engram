---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/instructions.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The first build gave `memory_guard` a line of the server instructions ("Before answering from shared memory, memory_guard gives what you may be told, capped, with a decision_id."). The agent profile's instructions test failed: 2,585 characters against the budget of 2,500 (ADR 0060, decision 10).

**Why.** With every toolset the instructions already take 2,477 characters; no line naming the guard fits in the 23 left.

**Result.** The line was removed rather than the budget raised: the tool's description and the skill's tested loop say what the guard is for. The suite passes (35 tests).

**Consequence.** A later Govern card that needs an instructions line amends decision 10's budget.
