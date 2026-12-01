---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/seal.ts
supersedes: none
---

**What.** The content seal uses a synthetic IV (HMAC-SHA256 under a subkey over the associated data and plaintext), not a random nonce.

**Why.** Core draws no randomness; a provider nonce per seal would add a call and make stored bytes differ run to run.

**Result.** Sealing is deterministic: equal content in one item seals equally, which reveals only that equality; the residue result is byte-stable.

**Consequence.** If equality must be hidden, a later card takes a nonce from the provider; the envelope keeps Remnic's IV override for it.
