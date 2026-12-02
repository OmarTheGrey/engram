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
  - research/results/h3-erasure-residue-shred.json
supersedes: none
---

**What.** Under shred the issuer reads each wrapped key's sha256 before the offboarding, and the verifier searches a SQLite log's file and write-ahead log for it; on Postgres it does not.

**Why.** ADR 0051 names a WAL that kept a wrapped key; card E9.13's row finds it on Postgres in every case and on SQLite in none.

**Result.** `wrappedKeysIn` hashes every window of the right length in each hex run of the bytes. Found is unchecked, named with the operator key it opens under; not found is ok; Postgres's pages are the server's, so unchecked.

**Consequence.** A receipt for a shred on Postgres is unchecked until a verifier can read the server's pages.
