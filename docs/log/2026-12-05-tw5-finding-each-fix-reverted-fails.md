---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** Each fix of cards TW1, TW38 and TW3 was reverted locally, one at a time, and the delegation invariant run; each was then restored.

**Why.** The orchestrating session asked that the property bite on each.

**Result.** At SQLite seed -1691892064 each fails, shrunk to two or three operations. TW1's `importKind` without the importer: path 9:1:0:1:0:1:2:2:2:1:1:1:1, the agent's import recorded `import`. TW38's `actingSource` returning the key's source: path 3:3:2:3:2:3:4:0:2:2:2:2:2, a delegate key's write recorded `user`. TW38's key tool minting import keys: path 1:1:0:0:2:2:2:2:2:2, an import actor's import key's write recorded `import` (the key-tool test fails too). TW3's `engram/grant/candidate` dropped: path 0:0:1:2:1:3:3:3:4:4:4:4, the authority actor's grant on Dana's candidate; with the oracle's line dropped too, this file's own check fails at the same path. TW3's `engram/promote/owner-grants` dropped: path 41:0:1:0:0:1:1:3:2:2:2:2:2:2:2:2:2:2, on SQLite only. Postgres fails on the first four.

**Consequence.** None.
