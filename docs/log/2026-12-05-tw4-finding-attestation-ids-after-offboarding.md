---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW4
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/attest.ts
  - packages/core/src/plane/offboard.ts
  - docs/decisions/0042-verified-actors.md
supersedes: none
---

**What.** The review of card TW4 noted that `event_attestations` keeps each row's issuer and subject after the person they name is offboarded.

**Why.** ADR 0042 decision 8 says offboarding treats a subject as it treats actor ids; does the code erase it?

**Result.** No. `packages/core/src/plane/offboard.ts` redacts the erased scope's events and touches no attestation row, so a token's subject or an API key's id stays in the side table, digested by the hash chain, after erasure. Card TW4 shows those columns only to the credential's own actor, never to an agent or a self-asserted viewer, so no surface shows them to anyone else; the bytes remain.

**Consequence.** Their erasure is left to card TW29's closure of what a person's offboarding reaches.
