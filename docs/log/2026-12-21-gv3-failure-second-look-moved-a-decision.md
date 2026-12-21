---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/second-look.test.ts
supersedes: none
---

**What.** The branch as first built moved a registered decision. Its second look compared items under the lock with the reader's reach at the snapshot, where the base compared them with the whole projection. An item outside the snapshot's reach that a grant reached during the store's search was taken as new and matched by the plane: the read returned it beside the reader's own item, "2 of 2 candidates" where the base returned one, "1 of 1", and the read event's item ids and reason differed.

**Why.** Narrowing the snapshot to the reach dropped what the base knew of every other item's content before the search.

**Result.** Found by the independent review (finding 1), not by the oracle test, which shared the code that moved. Closed by the decision on the second look; `second-look.test.ts` reproduces it.

**Consequence.** See the oracle's blind spot.
