---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/core/src/plane/promote.ts
  - packages/mcp/test/twin-fact.test.ts
supersedes: none
---

**What.** The review found that accepting a waiting update left two open values: an agent's `twin_fact` wrote a candidate, and owner acceptance (`engram/promote/owner-person`), by the person or by an agent under delegated authority through `memory_approve`, made it active beside the person's fact, while the profile said "would replace".

**Why.** Owner acceptance (card E9.9) knows nothing of slots.

**Result.** Before the fix both acceptances were allowed. After it, `promotionDecision` refuses a candidate that would not merely append to its slot under `engram/twin/slot/accept-update`, with the next step in words; the person's own write retires the slot's pending proposals with a reason saying the person answered; a list's append is still accepted and lands beside. Tested as the person and through the MCP approve tool.

**Consequence.** Card TW8's confirmation should call `writeFact`.
