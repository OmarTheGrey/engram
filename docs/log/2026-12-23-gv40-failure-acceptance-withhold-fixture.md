---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV40
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/core/src/plane/withhold.ts
supersedes: none
---

**What.** After the implementation, one case of the acceptance test committed first (96253e053) still failed: it withheld a team item, and the plane refused (`person:omar has no item ... in its own person scope; nothing was withheld`).

**Why.** A withhold (card TW11) covers items in its owner's person scope only; the fixture was wrong, not the guard.

**Result.** The case now withholds a person-scope item granted to the asker, first showing it admitted, then answering as an unknown id, its owner still reading it. The other eleven cases are as committed.

**Consequence.** None beyond the test; recorded since the acceptance test changed after its commit.
