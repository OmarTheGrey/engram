---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/core/src/plane/retention.ts
supersedes: none
---

**What.** Kept on the declared list for `write`: a budget refusal (`item`, `event.decision`, `event.reason`, `event.policy_id`, `event.item`) and how many evictions a landing write caused (`retention`, its length).

**Why.** In a scope the writer may write to but not read, how many items others hold there decides whether trust.protect_trusted refuses the write (budgetRefusal) and whether an eviction happens at all. Both are decisions; the card puts making a budget refusal blind out of scope. The refusal's reason already counts nothing there (P4-4), so `retention.ts` and `write.ts` needed no new wording.

**Result.** The kit's test policies `budget-evict` and `budget-trust` (medium, a team row that cannot read role, a role budget of two) and a team-level asker show both in report mode.

**Consequence.** The evicted item's id is not kept: see the eviction finding.
