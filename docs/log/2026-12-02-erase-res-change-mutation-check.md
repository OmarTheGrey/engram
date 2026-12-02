---
date: 2026-12-02
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/erasure-gaps.test.ts
  - packages/adapters/test/mem0/sealed.test.ts
  - packages/adapters/test/letta/sealed.test.ts
  - packages/bench/test/residue/check.test.ts
supersedes: docs/log/2026-12-01-erase-res-change-mutation-check.md
---

**What.** The card's mutants rerun after the fix pass, with six new ones, one at a time.

**Why.** The first entry recorded both `owed` guards surviving alone; the fix pass pins them and adds code to mutate.

**Result.** All killed. Id guard alone: 2 fail; ref guard alone: 2; no re-read before the delete: 2; no write-back: 2; purge flag: 12; sealed-record purge: 1; Mem0 ranking: 1; wrapper writing unsealed: 4; Letta unsealed in the check: 1; sealed-history line removed: 1; old history line kept under shred: 1; Mem0's threshold ignored: 1; its top k ignored: 1.

**Consequence.** None.
