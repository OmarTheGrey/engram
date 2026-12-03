---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.9c
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/grants.ts
  - packages/core/src/policy/promotion.ts
supersedes: none
---

**What.** The hold is judged as the acceptance judged it: `contentGuard` with no version before the item, then `injectionHold` on the item's kind under the policy's profile, the item carrying the grants the change would leave; a guard's refusal counts as a hold.

**Why.** At acceptance `evaluateWrite` sees the candidate as the version before, so the guards' skip for an unchanged active rewrite never applies; passing no version before reproduces that. A guard that now refuses the content is stricter than a hold, and no acceptance could have landed past it under the same policy, so failing closed costs nothing legitimate.

**Result.** `heldByGuards` in `packages/core/src/policy/grants.ts`, the one helper, returns the rule id; the refusal names it.

**Consequence.** Cost if wrong: an owner under a policy changed between handles to block mode could not grant an item accepted under the earlier policy; the remedy is the reviewer path.
