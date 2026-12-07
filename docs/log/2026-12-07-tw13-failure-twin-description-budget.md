---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** After the rebase over cards TW12 and TW8, the agent profile's listing test failed: the twin toolset's descriptions took 2,095 characters against their budget of 2,000 (ADR 0060's amendment of card TW6).

**Why.** Cards TW12 (`twin_grant_facet`) and TW8 (`twin_confirm`) each added a tool to the toolset; `twin_ask`, at 249 characters, was the longest of the three new ones.

**Result.** `twin_ask`'s description cut to 147 characters, keeping what it reads as, what it answers and that the agent cites ids; the budget is unchanged and the test passes. Raising the budget was the alternative, an amendment the card had no reason to make.

**Consequence.** The next twin tool has about 70 characters of room, or a budget amendment.
