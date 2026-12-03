---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/diff.ts
  - docs/decisions/0057-scope-diff-as-the-timeline-at-two-points.md
supersedes: none
---

**What.** Only a viewer who may read the scope as a member (`readableScope`) is answered; anyone else, a grantee of some of the scope's items included, gets one refusal, the same words for every scope, holding items or not.

**Why.** Members are the audience of the scope's timeline, so a diff tells them nothing new about what exists. A grantee sees no events of the scope today; a diff would tell it when its access began or ended. Who-can-read refuses a scope the same way.

**Result.** Grants never decide a side. The unit test, the route test and the leak suite check the refusal is alike for a scope holding canaries and one holding none.

**Consequence.** If wrong, a grantee cannot diff what it was granted; a later card can add that with a rule for grants changed between the points.
