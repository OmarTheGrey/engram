---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.9c
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/grants.ts
  - packages/core/test/unit/plane/grant-after-acceptance.test.ts
  - packages/core/test/property/invariants.test.ts
supersedes: docs/log/2026-12-03-e9-9c-decision-last-activation.md
---

**What.** The plane's "last activation" reading stands, and is now tested: the earlier entry's "Unit cases pin each branch" was not true of reading the first activation instead (review E99C-1).

**Why.** Every case started from an item first written as a candidate, so its first activation was its last. An item first written active with clean text and later rewritten by a tool into held content is the ordinary way a held item arises; reading the first activation would let its owner accept and grant it.

**Result.** A unit case writes Dana's item clean and active, her tool rewrites it held, she accepts and grants: refused under `engram/grant/held-review`, Sam reads nothing. Mutant M4 (keep the first activation) fails that case and invariant 2's fifth run, which now draws a clean active first version half the time (22 refusals there).

**Consequence.** The rest of the earlier entry stands.
