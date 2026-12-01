---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/bench/src/residue/check.ts
  - packages/bench/src/residue/keys.ts
  - research/scripts/h3_erasure_residue.py
  - research/configs/h3-erasure-residue-shred.json
supersedes: none
---

**What.** Card X19's residue check runs under shred: a seeded key provider, the files store behind its wrapper, and the wrapped keys searched for in the log's bytes; the script takes `erasure` from its config.

**Why.** Step 4 of the card: X19 rerun under shred.

**Result.** `packages/bench/test/residue/check.test.ts`, 11 passed; without `erasure` the outcome has no new field, so card X19's row is unchanged.

**Consequence.** A new proof-of-concept row, `h3-erasure-residue-shred`.
