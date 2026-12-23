---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV4
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/items.ts
  - packages/core/test/bench/count.test.ts
supersedes: none
---

**What.** A snapshot holds the reach rows (the columns of the asker's scopes' items, each granted item whole) and its scopes; two unread fields went in review. Its key is the actor's id, level and sorted memberships with the policy's id, version and read section, never the policy object. A read by id does not use it. The clearance per purpose and category joins it with card GV10.

**Why.** The reach rows are the resolve stage's cost; scopes and holders are pure functions of the actor. A key on the object missed every call where a surface builds a plane per request with its policy parsed again (`count.test.ts` showed it). A read by id reads one item under the lock and counts its reach from the projection's counts already.

**Result.** Under the lead's delegation of 2026-12-03.

**Consequence.** A snapshot's memory grows with its asker's reach, bounded by the row limit.
