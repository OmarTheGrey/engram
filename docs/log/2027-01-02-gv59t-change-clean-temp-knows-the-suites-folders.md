---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/clean-temp-kinds.ts
  - scripts/clean-temp.ts
  - scripts/test/clean-temp.test.ts
supersedes: none
---

**What.** `make clean-temp` can remove the folders the test suites left, and nothing was removed.

**Why.** It knew only the folders of sessions, by five prefixes. Whether the others go is the lead's to say.

**Result.** Each kind is known by its exact name and by everything it may hold, by exact path, written from what the folders held. One file more, a name one letter otherwise, or a link not named for its kind, and the folder is kept and listed. A link that is named is removed itself and never followed. A Postgres folder stays while its server's process is there. Tested on made folders; on the real ones only `DRY=1` was run.

**Consequence.** `make clean-temp DRY=1` first, then without, once the lead agrees.
