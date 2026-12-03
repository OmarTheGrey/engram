---
date: 2026-12-03
author: claude-agent
type: change
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/fs-safe.ts
  - packages/adapters/src/files/index.ts
  - packages/adapters/src/letta/index.ts
  - packages/adapters/src/mcp-memory/index.ts
  - packages/adapters/src/mem0/index.ts
  - packages/adapters/src/sealing.ts
  - packages/adapters/test/files/conditional-delete.test.ts
  - packages/adapters/test/letta/conditional-delete.test.ts
  - packages/adapters/test/mcp-memory/conditional-delete.test.ts
  - packages/adapters/test/plane/conditional-purge-files.test.ts
supersedes: none
---

**What.** Each adapter implements the conditional delete as atomically as its store allows, and the sealing wrappers and Letta's deferred opener pass it through.

**Why.** The card asks for the strongest guarantee each store can give, and a named window where it cannot.

**Result.** Fake: one synchronous step. Files and Letta: under the lock, an atomic rename aside to a tombstone, the moved bytes judged, then unlinked (Letta: committed with the index) or linked back, never over a newer file; a stopped process's tombstone is put back. mcp-memory: under the lock the MCP server shares. Mem0: get, compare, delete, best effort. Sealed: the inner store compares sealed bytes. A hand edit after the compare survives on files and Letta (tests with a seam); mutation of the tombstone judge fails 2 tests.

**Consequence.** Mem0 keeps a window of its own two calls; the receipt and the residue limits name it.
