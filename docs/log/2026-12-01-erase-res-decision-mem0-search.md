---
date: 2026-12-01
author: claude-agent
type: decision
card: ERASE-RES
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/src/mem0/sealed.ts
supersedes: none
---

**What.** A sealed Mem0 store searches by listing the scopes and ranking opened content by the cosine of the injected embedder's vectors, with Mem0's defaults (0.1, 20); the vectors are never stored.

**Why.** Mem0 would embed and rank ciphertext. Storing a plaintext embedding would leak what the seal hides (embeddings are invertible in part; ADR 0051 counts them as derived data), and Mem0's add takes text, not a vector.

**Result.** Mem0's keyword and entity boosts are lost on sealed content, and a search costs one embedding per record. `sealed.test.ts` pins the order and the top k.

**Consequence.** Fine for a person scope's size; a large sealed scope would want a cache of vectors in memory.
