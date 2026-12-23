---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/chain.ts
  - packages/server/src/disclosure.ts
  - packages/view/src/view.ts
supersedes: docs/log/2026-12-23-gv18-decision-stub-leaf-shown.md
---

**What.** The stored stub keeps number and leaf. Every reader, in every mode, is shown `rolled up; its reason and explanations are in a rollup file, which the operator finds by the read's seq`. POST /explain answers `rolled_up.rollup` and `rolled_up.file` without the option and removes both under it; `rolled_up.sha256` stays declared kept, a 64-hex digest.

**Why.** One core line covers every path a stub's reason reaches, which a server redaction would not. Numbering every rollup call would write empty files. The digest is kept: which of a reader's reads share a file depends only on when the operator cut, and it cannot be rebuilt without the operator's key. Without the option explain keeps the number, adding only that some hidden events were reads; seqs already show how many exist.

**Result.** Chain, verifier and presets unchanged.

**Consequence.** The operator finds a file by seq range or digest.