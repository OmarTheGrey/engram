---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW46
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/src/lint/near-duplicate.ts
  - packages/core/src/twin/slots.ts
supersedes: none
---

**What.** Core now holds two MinHash implementations, card L5's in `lint/near-duplicate.ts` and card TW46's in `twin/temporal.ts`, and TW46 repeated `sameSlot` beside `slots.ts`.

**Why.** L5's is 32-bit FNV with its own derived parameters over content shingles; TW46's keeps Graphiti's 64-bit values, bands of 4 and 0.9 over name 3-grams, and its tests pin them. Merging would change one card's registered parameters.

**Result.** `sameSlot` is unified: exported from `slots.ts` and reused by `proposeFactContradictions`. The MinHash is not unified; TW46 reuses only L5's `jaccard`, and the header says the two indexes differ.

**Consequence.** A later card may share the hashing if both parameter sets are kept.
