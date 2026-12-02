---
date: 2026-12-02
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/src/mem0/index.ts
  - packages/adapters/src/mem0/sealed.ts
  - packages/adapters/test/mem0/sealed.test.ts
supersedes: none
---

**What.** Review finding ERASE-RES-4: a Mem0 adapter exposes the top k and threshold it was made with (`Mem0Adapter`), and `sealMem0Adapter` searches by them instead of options of its own.

**Why.** A Mem0 adapter made with other search options and then sealed searched with the defaults.

**Result.** A test with a threshold of 0.8 keeps only the exact match where the default keeps both; one with a top k of 1.

**Consequence.** ADR 0051's amendment says so.
