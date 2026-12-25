---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/server/src/disclosure.ts
  - packages/core/test/unit/plane/withhold-side-doors.test.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** A write under the id of an item above the writer's clearance, into the scope the writer belongs to and the item lies in, keeps card TW11's F3 wording: judged as by a writer who is no member of that scope ("is not a member of"). The declared list's gate clauses gain that clause for a request naming a hidden id.

**Why.** The new kit pairs met this reason, which no declared clause matched. Changing the write to the opaque "held by an item you cannot access" refusal broke F3's tested equivalence with an outsider's write; the scope named is the writer's own input.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** Withheld and above-clearance ids answer a write alike.
