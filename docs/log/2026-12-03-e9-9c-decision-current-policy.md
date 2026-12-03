---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.9c
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - packages/core/src/plane/grants.ts
  - packages/core/src/policy/grants.ts
supersedes: docs/log/2026-12-03-e9-9c-decision-judged-as-at-acceptance.md
---

**What.** The hold is judged as an acceptance judges it (`contentGuard` with no version before, then `injectionHold` on the item's kind; a guard's refusal counts), under the policy in force at the grant change, not the acceptance's (review E99C-3).

**Why.** Every gate judges under the policy the plane holds; the log does not record which policy wrote an event.

**Result.** Both directions are stated in ADR 0049's amendment. Guards or a screen turned on after an acceptance only a review rule held now refuse the grant (fail closed, reviewer path). Guards and screen turned off since an acceptance of a held item leave the log unread and the grant allowed. A switch to block mode refuses too.

**Consequence.** An operator who turns the guards off also lifts this check, as every other guard check.
