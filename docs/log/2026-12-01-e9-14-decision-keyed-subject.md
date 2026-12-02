---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/crypto/digest-key.ts
supersedes: none
---

**What.** The subject is an HMAC-SHA256 under the log's digest key (card E2.16) with its own domain tag, and erased item ids are left out.

**Why.** The task allows ids only as keyed hashes; a per-receipt salt in the receipt would let anyone confirm a guessed person id.

**Result.** A holder of the receipt alone cannot tell whom it names; a verifier with the log recomputes it, under an earlier key after a rotation too (tested). Item ids are not needed: the Merkle root already binds exactly which events were redacted and erased.

**Consequence.** If wrong, a data subject cannot check a receipt names them without the operator; adding a subject-held tag is additive.
