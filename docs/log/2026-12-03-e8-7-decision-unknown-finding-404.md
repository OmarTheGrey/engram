---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/server/src/app.ts
  - packages/server/test/findings.test.ts
supersedes: none
---

**What.** An id that names no open finding the actor may see (unknown, answered, restated, out of its sight, or an item's id) is refused with one error, UnknownFindingError, one message, answered 404, before the log is touched.

**Why.** As card RD2 made an unknown read and another actor's read answer alike: a different answer would tell a non-member that a finding exists in a scope it cannot read.

**Result.** The route test checks four such ids answer word for word alike; the leakage suite compares each hidden canary id with the never-held id, all alike.

**Consequence.** Nothing else.
