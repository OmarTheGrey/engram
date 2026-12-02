---
date: 2026-12-01
author: claude-agent
type: finding
card: OKP
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/keys.ts
supersedes: none
---

**What.** A surface running with the old key after a rotation fails closed on every key it has not cached and wraps no new key until restarted with the new key.

**Why.** The provider is loaded once per workspace; there is no reload.

**Result.** The command's output says to restart surfaces with `ENGRAM_OPERATOR_KEY` naming the new file.

**Consequence.** A reload on the variable's file changing is a later card's.
