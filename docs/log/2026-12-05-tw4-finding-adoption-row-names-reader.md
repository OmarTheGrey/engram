---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW4
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/attest.ts
  - packages/core/src/plane/attestations.ts
  - packages/core/test/unit/plane/attestations.test.ts
supersedes: none
---

**What.** An adoption's attestation row names the reader whose request ran it, not the event's actor.

**Why.** Card TW4 shows rows beside visible events; would any row tell a viewer more than its event?

**Result.** Yes, one kind. A store's adoption runs before a read and appends the store owner's events (ADR 0042 decision 8), visible to every member of the store's scope, while the row's requester is whoever read, over which surface and with which credential. Shown as stored, it would tell other members who read and when, though a read is shown only to its maker (ADR 0009 D5). The projection withholds every adoption's entry, with or without a row, from all but the reader the row names, and any row naming neither the event's actor nor the viewer (`attestations.test.ts`, two cases).

**Consequence.** Stated in ADR XXXX, decision 4.
