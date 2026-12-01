---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/plane.ts
supersedes: none
---

**What.** Sealing in the write path: `appendEvent` stores, projects and chains the sealed event and returns the plaintext one; every reader in core parses through `parseEvent` and `parseItem`; `createPlane` needs a key provider under shred; a write into a shredded scope is refused (`engram/erasure/shredded`) and a sealed record that does not open is refused by adoption (`engram/adopt/sealed`).

**Why.** Step 2 of the card; decisions 4, 5 and 8 of ADR 0051.

**Result.** The seal tests above; the whole `@engram/core` project passes (see the guard measurement).

**Consequence.** No byte moves without a provider: the parse is `JSON.parse` on a handle with none.
