---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
supersedes: none
---

**What.** In the log, sealed content under a shredded key opens to `[erased]`; content that does not authenticate is an error; a store's record that does not open stays sealed.

**Why.** A promoted item's history in the person scope stays sealed after the shred and must still be readable as events; a forged body must never pass as plaintext.

**Result.** Tested: a copy of a sealed body opens to the marker after the shred.

**Consequence.** Nothing.
