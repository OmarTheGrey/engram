---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/operator-key.ts
supersedes: none
---

**What.** The operator key is a JSON file of 32 random bytes with an id derived from the key (`ok-` and 16 hex digits of a tagged sha256), wrapped with AES-256-GCM and a random nonce per wrap; no passphrase.

**Why.** ADR 0038 has the operator hold a key file for signing; a derived id lets two keys never share an id, so `rewrapDataKeys`' refusal of the same id means the same key, and an edited file is caught.

**Result.** A passphrase (scrypt) would add KDF parameters to bound and a prompt no surface has; random bytes need neither.

**Consequence.** If wrong, a passphrase provider can be added beside it behind the same interface.
