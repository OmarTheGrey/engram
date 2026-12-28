---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV69
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** A receipt names the person's offboardings before its own, each with its results and manifest root. An erasure without a report gets no receipt of its own.

**Why.** A receipt rests on a report event, and one appended later in the first run's name would record what did not happen. The erase events and their manifest are in the chain, so the next run can state them and a verifier can recompute them.

**Result.** The field is optional. A receipt issued before the card is recomputed as it was, keeps its verdict and gains a note.

**Consequence.** Two things stay unchecked, and are said: the bytes of a log whose key an earlier run shredded, since its digest can only be read before the shred, and a record left in another store.
