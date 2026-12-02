---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The card's choices are recorded as a dated amendment to ADR 0051, not a new ADR.

**Why.** The receipt adds no architecture: it reuses E9.15's envelope, E1.6's chain and E2.16's key, and states ADR 0051's guarantees per store.

**Result.** The amendment says what a receipt names of a shred, the per-store limits, what a verifier rereads and the keyed subject; it changes no decision of ADR 0051.

**Consequence.** For acceptance under the lead's delegation.
