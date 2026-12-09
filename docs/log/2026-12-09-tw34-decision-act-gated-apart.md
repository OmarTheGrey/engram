---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW34
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/attestations.ts
  - docs/decisions/0066-whose-act-on-the-timeline.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** A token's `act` claim is shown to every viewer shown the row attested except one the surface marks self-asserted; a model-sourced viewer and a delegate key see it, never the issuer or subject. The core flag `acts` defaults to `credentials`.

**Why.** The review of card TW34 (S1) hid it from those viewers with the issuer and subject, which left no MCP session able to read it, against the lead's rule of 2026-12-09. The stored form is only `iss` and `sub` names checked free of control, format and separator characters, not a credential. The alternative, an exception for the MCP's content actor alone, would have kept a delegate key over HTTP blind.

**Result.** Row I15 records the refinement of ADR 0066 decision 3.

**Consequence.** An issuer that puts an address in `sub` shows it to the person's agents as well as to colleagues.
