---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW4
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/XXXX-whose-act-on-the-timeline.md
  - packages/core/src/plane/attestations.ts
  - packages/server/test/attestation-view.test.ts
supersedes: none
---

**What.** What a viewer sees of an event's attestation (ADR XXXX), decided by the orchestrating session under the lead's delegation of 2026-12-03.

**Why.** ADR 0042 records the rows and names no reader; a person must tell their own act from their agent's.

**Result.** One entry per event `visibleEvents` shows, by seq; nothing for a hidden or absent seq. Method and surface always, a moved-out view's too; issuer and subject only of the viewer's own credential, never to a self-asserted viewer; an adoption's entry withheld from all but its reader; an event with no row `unattested`. A source only where the shown event states it (a write's note) or ADR 0060 fixes it, never from the key file. Rejected: a field on POST /events, nothing for a moved-out view, identifiers for all, a new MCP tool (descriptions at 6,358 of 6,500).

**Consequence.** Card TW34's new column reads by name and decides its own disclosure.
