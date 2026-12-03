---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0027-http-contract-client-and-inspector.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0027, which owns the timeline's rule, gains a dated amendment: a write moving an item out of a scope is on that scope's timeline, as a move out under a fixed rule id when the member may not read where it went; `POST /events` derives moves over the whole log; the scope diff cuts by the same rule. `docs/decisions/consistency.md` gains row R8 (0027 and ADR 0057, refine, stated).

**Why.** Second verification finding V2-7: the rule was recorded only in the diff's ADR, `docs/architecture.md` and `visible.ts`. Accepted under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Result.** The timeline's owning ADR states the rule it follows.

**Consequence.** None beyond the records.
