---
date: 2026-12-02
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
supersedes: docs/log/2026-12-01-okp-decision-files-store-sealed.md
---

**What.** The opener wraps the files and Letta stores under shred or with a key named; Mem0 is not opened by the opener, and the MCP memory file stays unsealed.

**Why.** Card ERASE-RES sealed Mem0 and Letta, which made the earlier entry's sentence (Mem0, Letta and the MCP memory file stay unsealed) false for Letta.

**Result.** `sealingWrapperOf` names the two wrappers; verify-receipt uses the same table.

**Consequence.** Nothing.
