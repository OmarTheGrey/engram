---
date: 2026-12-01
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/receipt.test.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** Ten mutants of `receipt.ts` were run against the receipt tests, each restored after: the store's contradiction count, the head check, the record comparison, the target coverage, the signature, the key tombstone, the live key, the store's residue and the subject.

**Why.** The testing convention asks for a mutation check of each deliverable's key test.

**Result.** Eight were killed at once. Two survived (the tombstone check and the live-key check), since the only shred tamper restored a row as live, which trips both; tests now pin a tombstone whose shred time is wiped (keys), a new live version (keys), a deleted tombstone and a changed operator key (record). With them all ten are killed.

**Consequence.** Nothing further.
