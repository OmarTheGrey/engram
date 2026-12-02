---
date: 2026-12-02
author: claude-agent
type: finding
card: OKP
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** No surface opens a Mem0 store, so `sealMem0Adapter` is reached by the residue check and the tests only.

**Why.** The opener's stores are files, Letta and the MCP memory file; Mem0 needs an embedding model wired at the surface.

**Result.** A backlog row, "Mem0's sealing on the surfaces": once a surface opens Mem0 it adds the wrapper to `sealingWrapperOf`.

**Consequence.** Nothing now.
