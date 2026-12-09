---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/app.ts
  - packages/server/src/keys.ts
  - packages/core/src/events.ts
  - packages/server/test/person-acts-review.test.ts
supersedes: none
---

**What.** Review finding 1: a key an agent made for its person outranked the agent, and nothing named its later acts as the agent's; its own seen mark could hide the key's notice.

**Why.** Such a key is a standing delegation, so every use is an agent's act the person should see.

**Result.** The key file marks it with its mint plan; a served surface treats it as delegated, attests every act `delegated`, tails every allowed event of its request with the clause naming the mint plan, and refuses its seen mark of its own notice. What remains: the trace exists only on a served surface that reads the key file; a copied key file or raw log access carries no mark, and revocation is the person's remedy (ADR 0071, Consequences).

**Consequence.** A key's uses gather on its notice; after the person's mark, the next use is a new notice.
