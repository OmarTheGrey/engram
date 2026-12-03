---
date: 2026-12-03
author: claude-agent
type: failure
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/sealing.ts
  - packages/core/src/crypto/seal.ts
supersedes: none
---

**What.** My first comment on the sealing wrapper's conditional delete said every rewrite seals under a fresh nonce, so a rewrite of the same plaintext would read as changed.

**Why.** I had not read core's seal: it is deterministic, a synthetic IV over the key, the plaintext and its associated data.

**Result.** Corrected before any test relied on it: the same item rewritten under the same key seals to the same bytes and is the same record; any other rewrite, or another key version, is refused.

**Consequence.** Nothing else changed; the wrapper's behaviour was right.
