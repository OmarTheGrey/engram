---
date: 2026-12-01
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/src/sealing.ts
  - packages/adapters/src/mem0/sealed.ts
  - packages/adapters/src/letta/sealed.ts
  - packages/adapters/test/mem0/sealed.test.ts
  - packages/adapters/test/letta/sealed.test.ts
supersedes: none
---

**What.** Sealing wrappers for Mem0 and Letta, over one helper the files wrapper now uses too.

**Why.** Under shred Mem0's own files kept 139 of 160 countable canaries' text and Letta's git objects all 160 (ADR 0051's amendment, item 6).

**Result.** `sealAdapter` seals on write and opens on read, list, search and history; `sealMem0Adapter` ranks opened content by the injected embedder; `sealLettaAdapter` matches it by `matchesLettaQuery`, now exported. Each passes the conformance suite through its wrapper (Mem0 44 passed, 7 skipped; Letta 91 passed, 11 skipped, with lexical recall). Under shred the report says a sealing store's own history holds the erased versions sealed (`offboard.ts`, text only).

**Consequence.** The residue check seals Mem0 and Letta under shred; ADR 0051's amendment of 2026-12-01.
