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
  - packages/core/test/unit/plane/grant-after-acceptance.test.ts
supersedes: none
---

**What.** A live grant to the owner, or to a co-member who already reads the item, is refused under `engram/grant/held-review` like any other (review E99C-2); the ADR 0049 amendment says so.

**Why.** Allowing them would need the gate to judge who already reads the scope (membership and the read matrix of every principal a pattern grant may cover), more logic for a grant that adds nothing; failing closed matches the acceptance's reading of every live grant (review E99B-5). Such a grant has no use: the owner and co-members read the item through the scope.

**Result.** A unit case pins both refusals.

**Consequence.** Cost if wrong: an owner cannot add a redundant grant to an accepted held item; nothing is lost.
