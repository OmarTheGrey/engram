---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/round-trips.test.ts
  - packages/server/src/attest.ts
  - packages/core/src/log/chain.ts
supersedes: none
---

**What.** At the served route a warm guard took four round trips, not three: the attesting handle inserts the event's attestation row and the chain then reads that row back to digest it, a read after a write to the same table that no prefetch can answer.

**Why.** The plane-level test keeps the chain but attests nothing, so it missed the served path; the new served test (`round-trips.test.ts`) found it (4, 4, 4, 4 with the note removed).

**Result.** The attesting handle notes the row it inserted (`noteAttestation`) and `linkEvent` digests that, once, for the event it names, instead of reading it back; the digest is the same by construction (`attestationRecord` normalises both). The attesting handle also forwards `prefetch`. Served guards now take at most three round trips and the chain, attestations included, verifies.

**Consequence.** None further.
