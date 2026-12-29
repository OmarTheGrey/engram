---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/db/kept-plans.test.ts
  - packages/core/src/db/postgres-worker.ts
supersedes: none
---

**What.** The review of the kept plans planted faults that their tests let through.

**Why.** The first tests asked for more than eight names, not for which, and none had a name lost while another waited for the lock, or one read of a batch failing beside sound ones.

**Result.** So the fetch, the read that costs the most, could have gone unkept, and the bound been cut to 16. Each is a test now: the texts the session holds are those sent ahead; the begin sent again waits only for what is left of its time; a failed read costs its batch nothing else; the count of the asker's own items visits none it owns elsewhere. Eight such faults planted now are all caught.

**Consequence.** The product was right in each case but one: names in doubt were not counted.
