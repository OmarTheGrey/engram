---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - docs/log/2026-12-01-e2-20-failure-medium-within-permissive.md
supersedes: none
---

**What.** A retention budget is compared only where the candidate's write gate admits that class at that level. A ttl is compared always: a dropped rule, a null ttl or a longer one where the ceiling has a ttl is a widening.

**Why.** A budget bounds what writes bring in, and where the candidate forbids the class no write brings any. A ttl bounds every read of an item already held, including one written under an earlier policy, so it matters whatever the gate admits.

**Result.** Medium is within permissive: permissive's budgets on episodic role, team and org items no longer count against medium, which forbids those writes. The ttl dimensions stay in the ceiling property.

**Consequence.** If wrong, a candidate that forbids a class but holds old items of it may keep more of them active than the ceiling's sweep would. That bounds eviction, not reads.
