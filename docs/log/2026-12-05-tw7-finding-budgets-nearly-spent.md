---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/instructions.ts
  - packages/mcp/test/agent.test.ts
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** The agent profile's budgets after card TW7: the server instructions take 2,466 of 2,500 characters with every toolset; the descriptions outside the twin toolset 6,494 of 6,500; the twin toolset 459 of 2,000.

**Why.** Card TW7 added one instructions line (`twin_fact`) and one twin tool, and changed no other description.

**Result.** The first form of the instructions line took 2,492; it was shortened. `memory_write`'s description was left as it was, though it now routes a fact to the keyed write, to keep the core budget.

**Consequence.** The next twin card that adds an instructions line amends ADR 0060's decision 10 or folds its line into the twin one.
