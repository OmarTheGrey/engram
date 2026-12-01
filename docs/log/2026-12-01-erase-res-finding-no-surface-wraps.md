---
date: 2026-12-01
author: claude-agent
type: finding
card: ERASE-RES
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - packages/adapters/src/index.ts
supersedes: none
---

**What.** No surface wraps a Mem0 or Letta store, as none wraps the files store: no surface supplies a key provider yet.

**Why.** Card E9.13 left the provider to a later card (ADR 0051's amendment, item 8).

**Result.** The wrappers are exported from `@engram/adapters` and used by the tests and the residue check only.

**Consequence.** The backlog row 'An operator key provider on the surfaces' now names wrapping the store as part of it.
