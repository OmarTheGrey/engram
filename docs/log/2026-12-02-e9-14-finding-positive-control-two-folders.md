---
date: 2026-12-02
author: claude-agent
type: finding
card: E9.14
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** The store check's positive control reads every live item whose store ref names the store's kind, from any root, so a log that wrote through two folders of one kind verifies unchecked under either folder.

**Why.** Noted by card E9.14's verification.

**Result.** Store refs name the adapter, not its root, so the log cannot tell which live record belongs to which folder.

**Consequence.** A later card can record a store's identity on its refs; until then such a receipt stays unchecked, never wrongly valid.
