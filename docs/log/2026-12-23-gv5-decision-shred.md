---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/text-index.test.ts
supersedes: none
---

**What.** Under `erasure.mode: shred` the index holds no plaintext of a sealed item: its row is marked sealed and carries no word. A guard matches the sealed items of its readable scopes by the plane's word match over the opened projection, as it matches an item reached by a grant outside those scopes.

**Why.** The card's Decision field: a plaintext index would outlive the shredded key, so shredding would no longer erase. The stated cost is that person-scope matching under shred stays linear in the asker's own person scope (and in its grants), never in another's.

**Result.** The shred test: the canary's word is indexed once, for the team item, never under the person scope's partition, and the owner's guard still finds both items with the word named.

**Consequence.** An offboarding also merges FTS5's segments, so no word of an erased item outlives it in a page.
