---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV34
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/core/test/property/timing-parity.test.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** Three limits, not closed. The refusal names no id, but an asker naming one id at a time learns which ids the server holds a credential for: an existence oracle over principals, not items. The asker names the audience, so a dishonest asker can name none (the card's Risks). An excluded item still costs the guard its in-reach work: the timing-parity arm proves the work independent of items outside the asker's reach, not of items the asker reads that the audience drops.

**Why.** Recorded so cards GV16, GV26, GV36 and GV41 inherit them: the gateway and the Slack door fill the audience from a channel's members, which closes the second and makes the first moot there.

**Result.** `memory_guard`'s refusal tells the agent to ask the user who is present and never to try ids one at a time.

**Consequence.** Card GV26's case states an asker-named audience is a claim.
