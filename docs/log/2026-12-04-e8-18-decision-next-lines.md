---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
supersedes: none
---

**What.** Every agent-profile error ends with one next: line from a fixed table keyed by outcome: deny, hold, unknown id, invalid arguments (with a minimal valid call), plane failure, not implemented (its card), confirm.

**Why.** An agent with no human to ask needs to know what to do after a refusal, and a fixed table keeps the wording testable.

**Result.** Tested for each outcome; the c7 profile's wording is unchanged.

**Consequence.** The skill of card E8.19 can quote the table.
