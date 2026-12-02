---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/adapter.ts
supersedes: none
---

**What.** What a receipt cannot prove per store is stated from the store's capabilities (a history of its own, sealed by Engram), never its name.

**Why.** AGENTS.md forbids store-specific branches in core; the task names Letta's git history and Mem0's files.

**Result.** Letta declares `native_history`, so its line names a history of its own, and the verifier reads it through `Adapter.history` (unchecked while it holds erased records). Mem0's own files are the line every store has: what it keeps beyond the records it lists is not reread.

**Consequence.** A store with copies its capabilities do not declare is covered only by the generic line.
