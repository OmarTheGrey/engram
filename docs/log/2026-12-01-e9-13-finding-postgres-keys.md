---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
supersedes: none
---

**What.** On Postgres the shredded data keys' wrapped bytes stay in the heap and WAL (20 of 20 persons in the heap, 18 to 20 in the WAL), as does the fact's provenance hash (153 to 160 of 160).

**Why.** Postgres neither zeroes dead tuples nor recycles WAL at once; sealing hides the text, not the wrapped key.

**Result.** With the operator key, those bytes still open every shredded person's sealed content; on SQLite secure_delete and the truncated WAL leave none.

**Consequence.** ADR 0051's decision 9 holds: on Postgres the erasure of these copies is complete only after an operator key rotation; the rotation command is the follow-up.
