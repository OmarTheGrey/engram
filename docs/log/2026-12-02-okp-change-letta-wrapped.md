---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/server/test/operator-key.test.ts
supersedes: none
---

**What.** The shared opener wraps a Letta store in card ERASE-RES's `sealLettaAdapter` under shred, or with a key named, beside the files wrapper, through one table (`sealingWrapperOf`); the MCP memory file has no wrapper.

**Why.** ERASE-RES built the wrappers and left their use on the surfaces to this card's provider.

**Result.** A test opens a Letta store under shred: it is marked sealing, a write leaves no plaintext in the repository's files and reads back; the MCP memory file is not marked. Dropping Letta from the table fails it.

**Consequence.** Mem0's wrapper is reached by no surface (finding).
