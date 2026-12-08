---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW15
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/core/src/twin/profile.ts
supersedes: none
---

**What.** GBrain's trust labels become five of our own, read from each evidence item's standing (card TW6) and source kind: `stated` (confirmed, user or import), `observed` (confirmed, document or tool), `guessed`, `unconfirmed` (adopted) and `external`.

**Why.** The card says "from its source kind", but the kind alone would call a model's words that a person saved again `user`; the standing is the plane's reading of who made the content (card TW61's rule), and ADR 0068 asks card TW17 to label a guessed item as the twin's guess.

**Result.** The evidence block shows `trust=` on every item; the answer's sources list says each in words. A confirmed item whose least trusted recorded kind differs from its own kind is split by its own kind, a residue the packet cannot resolve.

**Consequence.** None beyond the contract.
