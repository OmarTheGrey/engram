---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/grants.ts
supersedes: none
---

**What.** The grant-history refusal is a plane refusal after the gate allows, beside E1.7's swept-id refusal, with its own rule id, not a check in policy/evaluate.ts.

**Why.** It reads the log's history of the id (and of a promotion's source before that promotion), which the pure evaluator does not have; the card's files name write.ts and grants.ts.

**Result.** One helper, `heldUntrustedRefusal`, serves both paths; `checkWrite` reports it too, and the dogfood report's rule id list names it.

**Consequence.** Cards E2.16 and E9.13 follow in write.ts; the change is two functions and one call site in `decideWrite`.
