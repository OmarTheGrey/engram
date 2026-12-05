---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW9
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/attest.ts
  - packages/server/src/app.ts
supersedes: none
---

**What.** The review established that under `--insecure-loopback`, a request with the delegation header and a self-asserted `source: user` actor writes content recorded `user` with attestation `delegated`.

**Why.** Under the waiver the actor is taken as asserted; the delegation header only marks the attestation.

**Result.** Older than card TW9 and true of every content route, the interview's answer route among them. ADR 0060 records what an agent writes under delegation as the model's.

**Consequence.** A backlog row for card TW2 or a later card.
