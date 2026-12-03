---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.9c
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/grants.ts
  - packages/core/test/unit/plane/grant-after-acceptance.test.ts
supersedes: none
---

**What.** "Active only through the owner's own acceptance" is read from the log: the rule of the last allowed event of the item's id that made it active (its item active while the replay had it otherwise) must be `engram/promote/owner-person`, and the item active.

**Why.** A flag on the item would be a schema change (rule 5). The log already holds the activation. A same-content rewrite the guards do not judge again (V-9 skip) keeps the acceptance as the last activation, so it stays covered; a reviewer's release, a write landing active, and a rewrite into content the screen passes are not the owner's alone and take a grant as before.

**Result.** `activatedBy` reads the log only when a grant is added under `content_guards`. Unit cases pin each branch.

**Consequence.** Cost if wrong: an activation not visible in an event's item would be missed; none exists today.
