---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** A scope that never held a key is given one and shredded at once at offboarding.

**Why.** So a tombstone always stands and the refusal of later writes (decision 5) holds for every offboarded scope.

**Result.** Tested: a write after offboarding a never-keyed scope is refused.

**Consequence.** One key draw per such offboarding.
