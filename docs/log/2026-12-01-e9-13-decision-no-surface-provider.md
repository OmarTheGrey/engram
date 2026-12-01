---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** No surface gets a key provider in this card.

**Why.** The card's files are core and the files adapter, and its out-of-scope excludes other packages; a provider needs key custody the operator decides.

**Result.** A shred policy fails closed at `createPlane` on every surface, with the reason.

**Consequence.** A follow-up card builds the operator's provider and a rewrap command.
