---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV69
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/adapters/test/letta/second-receipt.test.ts
  - packages/core/src/receipt.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** Before the card, a person offboarded twice on Letta under shred had a second receipt that verified valid while the store still held both erased records in its git history.

**Why.** A verifier reads the history of the items a receipt names, and the second named none. Nor did it look for the shredded key in the log's bytes, since its receipt shredded none.

**Result.** The same probe over the base and over the card: the first receipt is unchecked in both, the second valid in the base and unchecked now, at the store and at the bytes. A record left in the store's listing was unchecked in both.

**Consequence.** The content in that history is sealed under a shredded key; its ids, times and hashes are not. A second receipt under shred is never valid, because the key's digest can be read only before the shred.
