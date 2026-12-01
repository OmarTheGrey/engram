---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/test/unit/crypto/seal-review.test.ts
  - packages/adapters/test/files/sealed.test.ts
supersedes: none
---

**What.** The verification's V-1, V-3 and V-6: a handle that seals refuses a plane or offboarding with another erasure mode, with a provider or without one; an offboarding's shred drops the scope's unwrapped keys from the handle's cache; promotion's key-making and offboard's refusal of shred without a provider are tested.

**Why.** A redacting offboarding without a provider on a sealing handle erased a sealed scope without shredding its key; the cache kept a shredded key in the heap; two guards had no test.

**Result.** Each has a test; the four mutants (no refusal, no cache drop, no key before the promotion's store write, no prepareSealing in offboard) are killed with vitest's cache off.

**Consequence.** ADR 0051's amendment, items 3 and 4, say so.
